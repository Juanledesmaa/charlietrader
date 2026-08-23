module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Reanimated 4 moved its babel transform into react-native-worklets.
    // Required by expo-dev-client's dev menu even though app code uses no
    // animations. Must stay last in the plugin list.
    plugins: ['react-native-worklets/plugin'],
  };
};
