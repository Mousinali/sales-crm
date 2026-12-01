# PM2 guide (move from systemd to PM2, 2 instances)

Why: the load test showed one Node process pinned at ~96% of one core while the
second core sat idle. PM2 lets you run one app process per core.

> **Read "Read this first" before you start 2 instances.** Running 2 copies of
> this app as-is will break chat/notifications and the login rate limit.

## Read this first: two things that break with >1 instance

1. **Socket.IO** (`server.ts`, `src/lib/socket.ts`). API routes call
   `getIO()?.to("user:5").emit(...)`. That only reaches sockets connected to
   *the same process*. With 2 instances, a message sent via instance A is never
   delivered to a user connected to instance B. Fix: add a Socket.IO adapter
   (`@socket.io/postgres-adapter` works with the `pg` you already have, no Redis
   needed) so instances relay emits to each other. Also, the Socket.IO
   long-polling handshake needs **sticky sessions** (nginx `ip_hash`, below).
2. **Login rate limit** (`src/lib/auth/rateLimit.ts`) is an in-memory `Map`.
   With 2 instances an attacker gets 2x the attempts (5 -> 10 per 15 min). The
   file already notes this. Acceptable short-term; move to a DB table later.

Until #1 is done, keep a single instance (`instances: 1`) and only use PM2 for
restarts/logs. That alone does **not** fix the CPU limit.

## 1. Install PM2

```bash
sudo npm install -g pm2
pm2 -v
```

## 2. Stop the systemd service

```bash
sudo systemctl disable --now sales-crm
```

(Otherwise both fight over port 3000.)

## 3. Create `ecosystem.config.cjs` in `/srv/sales-crm`

`.cjs` because `package.json` has `"type": "module"`.

PM2 **cluster mode does not work here**: it shares one port through Node's
cluster module, which breaks Socket.IO sticky sessions. Use **fork mode, one
process per port**, and let nginx balance.

```js
// /srv/sales-crm/ecosystem.config.cjs
const app = (port) => ({
  name: `sales-crm-${port}`,
  cwd: "/srv/sales-crm",
  script: "npm",
  args: "run start",
  exec_mode: "fork",
  env: { NODE_ENV: "production", PORT: port, UV_THREADPOOL_SIZE: 4 },
  max_memory_restart: "1500M",
  autorestart: true,
});

module.exports = { apps: [app(3000), app(3001)] };
```

`npm run start` already loads `.env.local` through `server.ts`, so env vars are
not repeated here.

## 4. Start it

```bash
cd /srv/sales-crm
npm run build                       # if not built yet
pm2 start ecosystem.config.cjs
pm2 status
```

Run as the same user that owns the files (the old unit used `www-data`; use
whichever user you run PM2 as and `chown` accordingly).

## 5. Survive reboots

```bash
pm2 save
pm2 startup systemd      # prints a sudo command: copy and run it
```

## 6. nginx: balance across both ports with sticky sessions

Edit `/etc/nginx/sites-available/sales-crm`:

```nginx
upstream sales_crm {
    ip_hash;                       # sticky: needed for Socket.IO polling
    server 127.0.0.1:3000;
    server 127.0.0.1:3001;
}

server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://sales_crm;     # was http://127.0.0.1:3000
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Caveat: `ip_hash` sends everyone behind one office NAT to the same instance.
Fine for normal use; it just won't balance a load test run from one machine.
For that, test with the login endpoint only (no sockets), or temporarily use
`least_conn` instead.

## 7. Daily commands

```bash
pm2 status                       # what's running
pm2 logs                         # all logs (Ctrl+C to exit)
pm2 logs sales-crm-3000 --lines 100
pm2 monit                        # live CPU/mem per process
pm2 restart all                  # restart (brief downtime)
pm2 reload all                   # rolling restart, one at a time
pm2 stop all
pm2 delete all                   # remove from PM2 (then `pm2 save`)
```

## 8. Deploy an update

```bash
cd /srv/sales-crm
git pull
npm ci
npm run migrate
npm run build
pm2 reload ecosystem.config.cjs
```

`reload` restarts the instances one at a time, and nginx keeps sending traffic
to the one still up (it retries the other upstream on connection failure).

## 9. Verify the fix

```bash
htop        # both cores should now be busy, 2 `node` processes working
```

Then re-run the k6 test. Expect roughly 2x capacity, not 3000 simultaneous
logins: argon2 is CPU-heavy and the box has only 2 cores. If you need more, use
a bigger VM and add more ports (3002, 3003...) to both the ecosystem file and
the nginx `upstream`.

## 10. Rollback

```bash
pm2 delete all && pm2 save
sudo systemctl enable --now sales-crm
# and point nginx proxy_pass back to http://127.0.0.1:3000
```

## Not covered

- The Socket.IO adapter code itself (not written yet; see "Read this first").
- Each instance has its own pg pool (default 10 connections). 2 instances use
  up to 20; check Postgres `max_connections` (default 100) if you add more.
