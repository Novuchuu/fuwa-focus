{
  description = "Fuwa Focus: focus timer and habit tracker with a companion who reacts to your sessions";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  # Private sibling library (phase 2 contract). Until fuwa-core#47 merges, build with:
  #   nix build --override-input fuwa-core github:Novuchuu/fuwa-core/cursor/nix-linux-flake-d6fc
  inputs.fuwa-core.url = "github:Novuchuu/fuwa-core";
  inputs.fuwa-core.inputs.nixpkgs.follows = "nixpkgs";

  outputs =
    {
      self,
      nixpkgs,
      fuwa-core,
      ...
    }:
    let
      # fuwa-core's flake currently builds fuwa-syncd on x86_64-linux only; add aarch64-linux here once core does.
      systems = [ "x86_64-linux" ];
      forAllSystems = nixpkgs.lib.genAttrs systems;
    in
    {
      packages = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          coreLib = fuwa-core.lib.${system};
        in
        {
          fuwa-focus = pkgs.callPackage ./nix/package.nix {
            tauriLinuxDeps = coreLib.tauriLinuxDeps pkgs;
            fuwaCore = coreLib.flakeSource;
            fuwaSyncd = fuwa-core.packages.${system}.fuwa-syncd;
          };
          default = self.packages.${system}.fuwa-focus;
        }
      );

      apps = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in
        {
          default = {
            type = "app";
            program = "${self.packages.${system}.default}/bin/fuwa-focus";
          };
        }
      );

      devShells = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          tauriLinuxDeps = fuwa-core.lib.${system}.tauriLinuxDeps pkgs;
        in
        {
          default = pkgs.mkShell {
            packages = with pkgs; [
              nodejs_22
              rustc
              cargo
              rustfmt
              clippy
              cargo-tauri
              pkg-config
              xvfb-run
            ]
            ++ tauriLinuxDeps
            ++ (with pkgs.gst_all_1; [
              gstreamer
              gst-plugins-base
              gst-plugins-good
              gst-plugins-bad
              gst-libav
            ]);
            shellHook = ''
              if [ ! -d ../fuwa-core ]; then
                echo "fuwa-focus devShell: clone ../fuwa-core beside this repo for path deps and @fuwa/core."
              fi
              export PKG_CONFIG_PATH="${
                nixpkgs.lib.makeSearchPath "lib/pkgconfig" tauriLinuxDeps
              }:${
                nixpkgs.lib.makeSearchPath "lib/pkgconfig" [
                  pkgs.openssl
                ]
              }"
              echo "Fuwa Focus dev shell (Node 22, Rust, Tauri Linux deps). From app/: npm ci && npm run verify"
            '';
          };
        }
      );

      checks = forAllSystems (system: {
        default = self.packages.${system}.fuwa-focus;
        smoke = import ./nix/smoke.nix {
          pkgs = nixpkgs.legacyPackages.${system};
          fuwa-focus = self.packages.${system}.fuwa-focus;
        };
      });

      nixosModules.default = ./nix/module.nix;

      homeManagerModules.default = ./nix/home-module.nix;

      overlays.default = final: _prev: {
        fuwa-focus =
          let
            system = final.stdenv.hostPlatform.system;
          in
          final.callPackage ./nix/package.nix {
            tauriLinuxDeps = fuwa-core.lib.${system}.tauriLinuxDeps final;
            fuwaCore = fuwa-core.lib.${system}.flakeSource;
            fuwaSyncd = fuwa-core.packages.${system}.fuwa-syncd;
          };
      };
    };
}