{
  description = "Fuwa Focus: focus timer and habit tracker with a companion who reacts to your sessions";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAll = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      # nix build / nix run / nix profile install
      packages = forAll (pkgs: rec {
        fuwa-focus = pkgs.callPackage ./nix/package.nix { };
        default = fuwa-focus;
      });

      apps = forAll (pkgs: {
        default = {
          type = "app";
          program = nixpkgs.lib.getExe self.packages.${pkgs.stdenv.hostPlatform.system}.default;
        };
      });

      # In a NixOS configuration: modules = [ fuwa-focus.nixosModules.default ]; programs.fuwa-focus.enable = true;
      nixosModules.default = ./nix/module.nix;

      overlays.default = final: _prev: { fuwa-focus = final.callPackage ./nix/package.nix { }; };
    };
}
