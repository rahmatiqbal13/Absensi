import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ChatLink } from "./chat-link";

describe("ChatLink", () => {
  it("links to /pesan labelled Pesan", async () => {
    render(<ChatLink load={async () => 0} />);
    const link = screen.getByRole("link", { name: "Pesan" });
    expect(link.getAttribute("href")).toBe("/pesan");
  });

  it("shows the unread count", async () => {
    render(<ChatLink load={async () => 3} />);
    expect(await screen.findByText("3")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Pesan, 3 belum dibaca" })).toBeTruthy();
  });

  it("caps the badge at 9+", async () => {
    render(<ChatLink load={async () => 12} />);
    expect(await screen.findByText("9+")).toBeTruthy();
  });

  it("shows no badge when nothing is unread", async () => {
    const { container } = render(<ChatLink load={async () => 0} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector("[data-badge]")).toBeNull();
  });
});
