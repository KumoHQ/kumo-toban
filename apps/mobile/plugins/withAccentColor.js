const { AndroidConfig, withAndroidColors, withAndroidColorsNight, withAndroidStyles } = require("expo/config-plugins");

const { Colors, Styles } = AndroidConfig;

// What Android draws itself, the text caret and alert buttons, is teal unless the theme has an accent colour.
module.exports = function withAccentColor(config, { light, dark }) {
  const setTo = (value) => (config) => {
    config.modResults = Colors.assignColorValue(config.modResults, { name: "accent", value });
    return config;
  };
  config = withAndroidColors(config, setTo(light));
  config = withAndroidColorsNight(config, setTo(dark));
  return withAndroidStyles(config, (config) => {
    config.modResults = Styles.assignStylesValue(config.modResults, {
      add: true,
      parent: Styles.getAppThemeGroup(),
      name: "colorAccent",
      value: "@color/accent",
    });
    return config;
  });
};
