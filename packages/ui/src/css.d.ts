/**
 * The ui package will do typecheck separately, and the side-effect CSS import in the component source code will also be directly involved in parsing.
 * Previously, only web/desktop declared *.css respectively, which caused TS2882 to be reported in this project when third-party styles were introduced inside the ui.
 * Add ui's own declaration here to make the type checking consistent with the actual packager processing method.
 */
declare module "*.css";
