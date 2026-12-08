import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import TruckScene from "../components/TruckScene";

describe("TruckScene wordmark layout", () => {
  afterEach(cleanup);

  it.each(["QORIVO", "QORIVONETW", "QORIVONETWORKX"])(
    "constrains a %s wordmark to the trailer panel",
    (brandName) => {
      const { container } = render(
        <TruckScene brandName={brandName} frame={0} />,
      );
      const wordmark = container.querySelector(".truck-scene__wordmark");

      expect(wordmark).toHaveTextContent(brandName);
      expect(wordmark).toHaveAttribute("textLength", "440");
      expect(wordmark).toHaveAttribute("lengthAdjust", "spacingAndGlyphs");
      expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    },
  );

  it("uses the expanded final-frame wordmark width", () => {
    const { container } = render(
      <TruckScene brandName="QORIVO" frame={100} />,
    );

    expect(container.querySelector(".truck-scene__wordmark")).toHaveAttribute(
      "textLength",
      "490",
    );
  });
});
