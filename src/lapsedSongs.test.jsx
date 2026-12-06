// @ts-nocheck
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { pickWelcomeSongs, isLapsed } from "./lapsedSongs";
import WelcomeBack from "./WelcomeBack";

const bhajans = [
  { n: "amma amma (malayalam)" },
  { n: "kanna... un ninaivil (tamil)" },
  { n: "manamohana krsna (hindi)" },
  { n: "radhe govinda (hindi)" },
  { n: "sri rama (sanskrit)" },
];

describe("pickWelcomeSongs", () => {
  it("uses favorites, most-viewed first, and drops songs no longer in the index", () => {
    const result = pickWelcomeSongs({
      favorites: { "sri rama (sanskrit)": "1", "radhe govinda (hindi)": "1", "gone song": "1", "amma amma (malayalam)": "1", "manamohana krsna (hindi)": "1" },
      views: { "radhe govinda (hindi)": 5, "manamohana krsna (hindi)": 2 },
      bhajans,
    });
    expect(result.source).toBe("favorites");
    expect(result.songs.map((s) => s.title)).toEqual(["Radhe Govinda (Hindi)", "Manamohana Krsna (Hindi)", "Amma Amma (Malayalam)"]);
  });

  it("falls back to the 3 most-viewed songs, decoding song keys", () => {
    const result = pickWelcomeSongs({
      favorites: {},
      views: { "kanna%2E%2E%2E un ninaivil (tamil)": 9, "sri rama (sanskrit)": 3, "amma amma (malayalam)": 3, "radhe govinda (hindi)": 1, "not in index": 50, "manamohana krsna (hindi)": 0 },
      bhajans,
    });
    expect(result.source).toBe("viewed");
    expect(result.songs.map((s) => s.name)).toEqual(["kanna... un ninaivil (tamil)", "amma amma (malayalam)", "sri rama (sanskrit)"]);
  });

  it("returns nothing with no favorites or views", () => {
    expect(pickWelcomeSongs({ favorites: null, views: null, bhajans })).toEqual({ source: "none", songs: [] });
  });
});

describe("isLapsed", () => {
  const now = Date.UTC(2026, 11, 6);
  it("is true only for a signed-in account whose date has passed", () => {
    expect(isLapsed({ uid: "u", expiresOn: now - 1, now })).toBe(true);
    expect(isLapsed({ uid: "u", expiresOn: now + 1, now })).toBe(false);
    expect(isLapsed({ uid: "u", expiresOn: undefined, now })).toBe(false);
    expect(isLapsed({ uid: undefined, expiresOn: now - 1, now })).toBe(false);
  });
});

describe("WelcomeBack", () => {
  it("shows favorites, ordered by the account's own views", async () => {
    const checkRefOnce = vi.fn().mockResolvedValue({ "sri rama (sanskrit)": 7 });
    render(<WelcomeBack uid='u' name='Asha' favorites={{ "amma amma (malayalam)": "1", "sri rama (sanskrit)": "1" }} bhajans={bhajans} load={() => Promise.resolve({ checkRefOnce })} />);
    expect(await screen.findByRole("heading", { name: "Welcome back, Asha" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Sri Rama (Sanskrit)", "Amma Amma (Malayalam)"]);
    expect(screen.getByText(/Your favorites/)).toBeInTheDocument();
  });

  it("falls back to viewed songs when no favorite is still in the index", async () => {
    const checkRefOnce = vi.fn().mockResolvedValue({ "radhe govinda (hindi)": 2 });
    render(<WelcomeBack uid='u' favorites={{ "renamed song": "1" }} bhajans={bhajans} load={() => Promise.resolve({ checkRefOnce })} />);
    expect(await screen.findByText("Radhe Govinda (Hindi)")).toBeInTheDocument();
    expect(screen.getByText(/sang most/)).toBeInTheDocument();
  });

  it("reads the account's own song views when it has no favorites", async () => {
    const checkRefOnce = vi.fn().mockResolvedValue({ "radhe govinda (hindi)": 4 });
    render(<WelcomeBack uid='u1' favorites={{}} bhajans={bhajans} load={() => Promise.resolve({ checkRefOnce })} />);
    expect(await screen.findByText("Radhe Govinda (Hindi)")).toBeInTheDocument();
    expect(screen.getByText(/sang most/)).toBeInTheDocument();
    expect(checkRefOnce).toHaveBeenCalledWith("songViews/u1");
  });

  it("renders nothing when there are no songs to show", async () => {
    const checkRefOnce = vi.fn().mockResolvedValue(null);
    const { container } = render(<WelcomeBack uid='u1' favorites={{}} bhajans={bhajans} load={() => Promise.resolve({ checkRefOnce })} />);
    await waitFor(() => expect(checkRefOnce).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
