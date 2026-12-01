# nginx fix for the CRM load problem

Goal: stop Node from rendering `/` and `/login` for every anonymous visitor.
Untested. Back up first, apply, check with `curl`, then re-run the k6 test.

Why: in the load test one `node` process sat at ~96% CPU on one core while
nginx was idle. `GET /` renders a React page (it calls `cookies()`) and then
redirects 307 to `/login`, which renders again. 2 renders per user.

## 0. Backup

```bash
sudo cp /etc/nginx/sites-enabled/sales-crm ~/sales-crm.nginx.bak
```

## 1. New file `/etc/nginx/conf.d/sales-crm-cache.conf`

This is in the `http` context, outside the `server` block.

```nginx
# Reuse upstream connections instead of opening a new one per request.
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      '';
}

# Any cookie at all -> skip the cache (anonymous visitors have none).
map $http_cookie $skip_login_cache {
    default 1;
    ''      0;
}

proxy_cache_path /var/cache/nginx/crm levels=1:2 keys_zone=crm:5m max_size=50m inactive=1m;
```

Create the cache directory:

```bash
sudo mkdir -p /var/cache/nginx/crm
sudo chown www-data /var/cache/nginx/crm
```

## 2. Edits in `/etc/nginx/sites-enabled/sales-crm` (443 server block)

Add these three blocks **above** the existing `location / { ... }`.

```nginx
    # A: `/` becomes a plain redirect; Node is never involved
    location = / {
        return 307 /login;
    }

    # B: cache the anonymous login page for 10s
    location = /login {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_cache crm;
        proxy_cache_valid 200 10s;
        proxy_cache_lock on;
        proxy_cache_key "$scheme$host$request_uri";
        proxy_cache_bypass $skip_login_cache $http_rsc;
        proxy_no_cache     $skip_login_cache $http_rsc;
        # Next marks dynamic pages no-store; we override that on purpose.
        proxy_ignore_headers Cache-Control Expires Vary;
        add_header X-Cache $upstream_cache_status;
    }

    # C: static files straight from cache, long TTL
    location /_next/static/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_cache crm;
        proxy_cache_valid 200 1h;
        proxy_ignore_headers Cache-Control Expires;
        add_header Cache-Control "public, max-age=31536000, immutable";
    }
```

In the existing `location /`, change one line:

```diff
-        proxy_set_header Connection "upgrade";
+        proxy_set_header Connection $connection_upgrade;
```

Without this, nginx sends `Connection: upgrade` on every request, which stops
connection reuse to Node. WebSockets still work: `$connection_upgrade` becomes
`upgrade` when the browser asks for it.

## 3. Apply and check

```bash
sudo nginx -t && sudo systemctl reload nginx

curl -sI https://salescrm.smscannon.in/        # expect 307, Location: /login
curl -sI https://salescrm.smscannon.in/login   # X-Cache: MISS, then HIT on the next run
curl -sI -H "Cookie: a=b" https://salescrm.smscannon.in/login   # must NOT be a HIT
```

Then open the site in a browser, log in, and send a chat message to confirm
Socket.IO still works.

## 4. Re-run the load test

```bash
cd ~/brute-test
k6 run -e BASE_URL=https://salescrm.smscannon.in compare-test.js
```

Before this fix: 181 req/s, 10.2% failed, p(95) 59s, 95 iterations/s.

## 5. Rollback

```bash
sudo cp ~/sales-crm.nginx.bak /etc/nginx/sites-enabled/sales-crm
sudo rm /etc/nginx/conf.d/sales-crm-cache.conf
sudo nginx -t && sudo systemctl reload nginx
```

## Risks

- `proxy_ignore_headers Vary` and the `$http_rsc` bypass are a best guess at
  how Next 16 serves `/login`. Confirm with the `curl` checks. If `/login`
  shows odd content, remove block B first.
- A page copy may be up to 10s old. The form posts to the API, which is not
  cached, so signing in still works.
- This helps anonymous traffic only. Logged-in requests and `/api/*` still
  run on one Node process (see `pm2-guide.md` for 2 instances).
