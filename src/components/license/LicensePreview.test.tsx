import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { LicensePreview, detectLicenseName } from "./LicensePreview";

describe("LicensePreview", () => {
  afterEach(() => {
    cleanup();
  });

  it("detects common open-source licenses heuristically", () => {
    expect(detectLicenseName("MIT License\n\nPermission is hereby granted, free of charge...")).toBe(
      "MIT"
    );
    expect(detectLicenseName("Apache License\nVersion 2.0, January 2004")).toBe("Apache-2.0");
    expect(detectLicenseName("GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007")).toBe("GPLv3");
    expect(detectLicenseName("GNU GENERAL PUBLIC LICENSE\nVersion 2, June 1991")).toBe("GPLv2");
    expect(detectLicenseName("Proprietary internal agreement for Acme Corp.")).toBe(
      "Custom License"
    );
  });

  it("renders license metadata card, detected badge, and paragraphs", () => {
    const mitText = [
      "MIT License",
      "",
      "Copyright (c) 2026 Devson1024",
      "",
      "Permission is hereby granted, free of charge, to any person obtaining a copy.",
    ].join("\n");

    render(<LicensePreview rawContent={mitText} />);

    expect(screen.getByRole("region", { name: "License document preview" })).toBeDefined();
    expect(screen.getByText("MIT")).toBeDefined();
    expect(screen.getByText("Software License")).toBeDefined();
    expect(screen.getByText("Copyright (c) 2026 Devson1024")).toBeDefined();
  });

  it("renders fallback badge and message for custom/empty license text", () => {
    render(<LicensePreview rawContent="All rights reserved." />);
    expect(screen.getByText("Custom License")).toBeDefined();
    expect(screen.getByText("All rights reserved.")).toBeDefined();
  });
});
