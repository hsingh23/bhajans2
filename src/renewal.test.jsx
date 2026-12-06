// @ts-nocheck
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renewBannerDue, ACCESS_EVENT } from "./renewal";
import RenewBanner from "./RenewBanner";

const DAY = 86400000;
const now = Date.UTC(2026, 11, 6);

describe("renewBannerDue", () => {
  it("shows in the last 30 days of access", () => {
    expect(renewBannerDue({ uid: "u", expiresOn: now + 20 * DAY, now })).toBe(true);
    expect(renewBannerDue({ uid: "u", expiresOn: now + 30 * DAY, now })).toBe(true);
    expect(renewBannerDue({ uid: "u", expiresOn: now + 1000, now })).toBe(true);
  });

  it("stays hidden with more than 30 days left, after expiry, or signed out", () => {
    expect(renewBannerDue({ uid: "u", expiresOn: now + 60 * DAY, now })).toBe(false);
    expect(renewBannerDue({ uid: "u", expiresOn: now + 30 * DAY + 1, now })).toBe(false);
    expect(renewBannerDue({ uid: "u", expiresOn: now - DAY, now })).toBe(false);
    expect(renewBannerDue({ uid: "u", expiresOn: undefined, now })).toBe(false);
    expect(renewBannerDue({ uid: null, expiresOn: now + 20 * DAY, now })).toBe(false);
  });

  it("stays hidden for 7 days after a dismiss", () => {
    const expiresOn = now + 20 * DAY;
    expect(renewBannerDue({ uid: "u", expiresOn, dismissedAt: now - 6 * DAY, now })).toBe(false);
    expect(renewBannerDue({ uid: "u", expiresOn, dismissedAt: now - 7 * DAY, now })).toBe(true);
  });
});

describe("RenewBanner", () => {
  beforeEach(() => localStorage.clear());
  const show = () =>
    render(
      <MemoryRouter>
        <RenewBanner />
      </MemoryRouter>,
    );

  it("links to /pay and hides on dismiss", () => {
    localStorage.uid = "u";
    localStorage.expiresOn = String(Date.now() + 20 * DAY);
    show();
    expect(screen.getByRole("status")).toHaveTextContent(/Your access ends [A-Z][a-z]{2} \d{1,2}, \d{4}\. Renew/);
    expect(screen.getByRole("link", { name: "Renew" })).toHaveAttribute("href", "/pay");
    fireEvent.click(screen.getByRole("button", { name: /dismiss/i }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(Number(localStorage.renewBannerDismissedAt)).toBeGreaterThan(0);
  });

  it("renders nothing with 60 days left", () => {
    localStorage.uid = "u";
    localStorage.expiresOn = String(Date.now() + 60 * DAY);
    show();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("appears once the account sync stores a date inside the window", () => {
    localStorage.uid = "u";
    show();
    expect(screen.queryByRole("status")).toBeNull();
    localStorage.expiresOn = String(Date.now() + 10 * DAY);
    act(() => window.dispatchEvent(new Event(ACCESS_EVENT)));
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});
