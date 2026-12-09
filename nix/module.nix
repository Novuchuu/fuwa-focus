# NixOS module: `programs.fuwa-focus.enable = true;` installs the app and opens the two ports a paired phone
# uses to find this computer and sync with it over Wi-Fi.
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
      description = ''
        The Fuwa Focus package to install. Apply `inputs.fuwa-focus.overlays.default` to nixpkgs, or set this
        to `inputs.fuwa-focus.packages.${pkgs.system}.fuwa-focus`.
      '';
    };

    openFirewall = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Open TCP port 47321 (sync) and UDP port 47322 (a phone looking for this computer) so a paired
        phone can sync over Wi-Fi. The app refuses connections from outside the local network either way.
      '';
    };

    autostart = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = "Start Fuwa Focus when a user logs into a graphical session.";
    };
  };

  config = lib.mkIf cfg.enable {
    environment.systemPackages = [ cfg.package ];
    networking.firewall = lib.mkIf cfg.openFirewall {
      allowedTCPPorts = [ 47321 ];
      allowedUDPPorts = [ 47322 ];
    };

    systemd.user.services.fuwa-focus-autostart = lib.mkIf cfg.autostart {
      description = "Fuwa Focus";
      wantedBy = [ "graphical-session.target" ];
      partOf = [ "graphical-session.target" ];
      serviceConfig = {
        ExecStart = lib.getExe cfg.package;
        Restart = "on-failure";
      };
    };
  };
}
