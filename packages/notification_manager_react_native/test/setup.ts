// Jest setup for the NotificationManager React Native SDK tests.

// The optional peer dependency is not installed in unit tests: make `require`
// throw so the SDK falls back to its in-memory inbox store.
jest.mock(
  '@react-native-async-storage/async-storage',
  () => {
    throw new Error('async-storage not installed in unit tests');
  },
  { virtual: true },
);
