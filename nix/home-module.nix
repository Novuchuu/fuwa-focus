# Home Manager: `programs.fuwa-focus.enable = true;`
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.programs.fuwa-focus;
in
{
  options.programs.fuwa-focus = {
    enable = lib.mkEnableOption "Fuwa Focus, a focus timer and habit tracker";

    package = lib.mkOption {
      type = lib.types.package;
      default = pkgs.fuwa-focus;
      defaultText = lib.literalExpression "pkgs.fuwa-focus";
      description = "The Fuwa Focus package to install.";
    };

    autostart = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = "Start Fuwa Focus when the graphical session begins.";
    };
  };

  config = lib.mkIf cfg.enable {
    home.packages = [ cfg.package ];

    xdg.autostart = lib.mkIf cfg.autostart {
      fuwa-focus = {
        name = "Fuwa Focus";
        comment = "Focus timer and habit tracker";
        exec = lib.getExe cfg.package;
        terminal = false;
      };
    };
  };
}