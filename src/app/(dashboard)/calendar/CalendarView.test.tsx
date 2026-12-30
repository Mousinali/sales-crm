// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import CalendarView from "./CalendarView";

describe("CalendarView invite picker", () => {
  it("filters the already-loaded roster client-side as you type, without re-querying the server under 3 characters", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          users: [
            { id: 2, name: "Bikash", role: "SALESPERSON" },
            { id: 3, name: "Mimi Roy", role: "MARKETING_HEAD" },
          ],
        }),
        { status: 200 },
      ),
    );
    render(<CalendarView initialEvents={[]} viewerId={1} />);

    fireEvent.click(screen.getByRole("button", { name: /new event/i }));
    // The invite picker is a dropdown now — open it to see the roster.
    await screen.findByLabelText(/^title$/i);
    fireEvent.click(document.getElementById("attendeeSearch")!);
    await screen.findByText("Bikash");
    expect(screen.getByText("Mimi Roy")).toBeInTheDocument();

    const initialCallCount = fetchSpy.mock.calls.length;
    fireEvent.change(screen.getByPlaceholderText(/search people by name/i), { target: { value: "bi" } });

    // Under 3 characters: the visible list narrows immediately (client-side),
    // but no new request should follow even after the debounce window.
    expect(screen.getByText("Bikash")).toBeInTheDocument();
    expect(screen.queryByText("Mimi Roy")).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(fetchSpy.mock.calls.length).toBe(initialCallCount);

    fireEvent.change(screen.getByPlaceholderText(/search people by name/i), { target: { value: "bik" } });
    await waitFor(() => expect(fetchSpy.mock.calls.length).toBeGreaterThan(initialCallCount));
    expect(fetchSpy).toHaveBeenLastCalledWith(expect.stringContaining("q=bik"));
  });
});

describe("CalendarView month grid", () => {
  it("renders a full grid of weekday columns and lets you click a day to open the new-event form with that date prefilled", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ users: [] }), { status: 200 }));
    render(<CalendarView initialEvents={[]} viewerId={1} />);

    expect(screen.getByText("Sun")).toBeInTheDocument();
    expect(screen.getByText("Sat")).toBeInTheDocument();

    const today = new Date();
    fireEvent.click(screen.getByTestId("today-cell"));

    const startsAtButton = await screen.findByLabelText(/date & time/i);
    expect(startsAtButton).toHaveTextContent(today.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }));
  });
});

describe("CalendarView edit", () => {
  it("re-saves an event at the same moment it was stored, in a non-UTC time zone", async () => {
    // The edit form used to show the UTC wall time and re-read it as local,
    // moving the event by the zone offset (5h30 in India) on every save.
    const previousTz = process.env.TZ;
    process.env.TZ = "Asia/Kolkata";
    try {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ users: [] }), { status: 200 }));
      const startsAt = "2026-11-18T10:11:00.000Z";
      render(
        <CalendarView
          initialEvents={[{ id: 7, title: "Lotus demo", description: null, type: "MEETING", starts_at: startsAt, created_by: 1, attendees: [] }]}
          viewerId={1}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: /^edit$/i }));
      fireEvent.click(await screen.findByRole("button", { name: /^save$/i }));

      await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith("/api/calendar/7", expect.objectContaining({ method: "PATCH" })));
      const patch = fetchSpy.mock.calls.find(([url]) => url === "/api/calendar/7")!;
      expect(JSON.parse(String(patch[1]!.body)).startsAt).toBe(startsAt);
    } finally {
      process.env.TZ = previousTz;
    }
  });
});
