module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      'expo-router/babel',
      // 👇 très important : ce plugin doit être le DERNIER
      'react-native-reanimated/plugin',
    ],
  };
};