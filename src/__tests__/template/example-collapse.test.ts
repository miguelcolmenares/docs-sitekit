import { MIN_HIDDEN_LINES, isLong } from "../../../template/src/examples/host/collapse";

const LINE = 23;

describe("isLong, the rule of the collapsed code panel", () => {
  it("collapses a block with at least two lines hidden under the limit", () => {
    expect(
      isLong({ scrollHeight: 500 + MIN_HIDDEN_LINES * LINE, clientHeight: 500, lineHeight: LINE }),
    ).toBe(true);
    expect(isLong({ scrollHeight: 900, clientHeight: 500, lineHeight: LINE })).toBe(true);
  });

  it("keeps a block whole when fewer than two lines would be hidden, so a button never reveals one line", () => {
    expect(
      isLong({
        scrollHeight: 500 + MIN_HIDDEN_LINES * LINE - 1,
        clientHeight: 500,
        lineHeight: LINE,
      }),
    ).toBe(false);
    expect(isLong({ scrollHeight: 500 + LINE, clientHeight: 500, lineHeight: LINE })).toBe(false);
  });

  it("keeps a block whole when all of it shows, which is what a short file measures", () => {
    expect(isLong({ scrollHeight: 300, clientHeight: 300, lineHeight: LINE })).toBe(false);
  });

  it("does not decide for a panel that is not laid out: a hidden panel measures zero, and is not a short one", () => {
    expect(isLong({ scrollHeight: 0, clientHeight: 0, lineHeight: LINE })).toBeUndefined();
    expect(isLong({ scrollHeight: 900, clientHeight: 0, lineHeight: LINE })).toBeUndefined();
  });

  it("does not decide when the line height is not a number of pixels (NaN from `normal`, or zero)", () => {
    expect(isLong({ scrollHeight: 900, clientHeight: 500, lineHeight: NaN })).toBeUndefined();
    expect(isLong({ scrollHeight: 900, clientHeight: 500, lineHeight: 0 })).toBeUndefined();
  });
});
