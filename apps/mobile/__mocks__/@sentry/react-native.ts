// Jest can't load the real SDK (its @sentry/core is ESM), and tests must never report: every test gets this.
export const init = jest.fn();
export const captureException = jest.fn();
