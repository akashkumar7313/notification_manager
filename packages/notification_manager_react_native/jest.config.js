module.exports = {
  preset: '@react-native/jest-preset',
  testMatch: ['<rootDir>/test/**/*.test.ts', '<rootDir>/test/**/*.test.tsx'],
  moduleNameMapper: {
    '^notification-manager-protocol$': '<rootDir>/../notification_manager_protocol/js/src/index.ts',
  },
  transformIgnorePatterns: [
    'node_modules/(?!(react-native|@react-native|@react-native-community|notification-manager-protocol)/)',
  ],
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
};
