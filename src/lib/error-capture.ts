import { describeError } from "./runtime-reporting";

export { describeError };

// h3 logs caught errors itself. Keep static operation labels and safe error
// classes, without expanding serialized provider objects or exception details.
const originalConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  originalConsoleError(
    ...args.map((arg) => {
      if (arg instanceof Error) return describeError(arg);
      if (typeof arg === "object" && arg !== null)
        return "Unclassified failure";
      return arg;
    }),
  );
};
