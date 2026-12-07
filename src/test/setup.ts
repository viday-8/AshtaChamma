import '@testing-library/jest-dom/vitest';

// Every test starts at the home address (screens now have their own addresses, and the address would carry over).
beforeEach(() => {
  window.history.replaceState(null, '', '/');
});
