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
      default = pkgs.callPackage ./package.nix { };
      defaultText = lib.literalExpression "pkgs.callPackage ./package.nix { }";
      description = "The Fuwa Focus package to install.";
    };

    openFirewall = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Open TCP port 47321 (sync) and UDP port 47322 (a phone looking for this computer) so a paired
        phone can sync over Wi-Fi. The app refuses connections from outside the local network either way.
      '';
    };
  };

  config = lib.mkIf cfg.enable {
    environment.systemPackages = [ cfg.package ];
    networking.firewall = lib.mkIf cfg.openFirewall {
      allowedTCPPorts = [ 47321 ];
      allowedUDPPorts = [ 47322 ];
    };
  };
}
