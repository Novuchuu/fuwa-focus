# Fuwa Focus on NixOS

The repository is a flake. It builds Fuwa Focus from source for Linux and has a NixOS module that installs it and
opens the two ports a paired phone uses to sync over Wi-Fi.

The first build compiles the app (several minutes); after that only changes are rebuilt.

## 1. Get the source

The repository is private, so clone it with your GitHub login (`gh` is already in your system packages):

    gh auth login                                   # once, if you haven't
    gh repo clone Novuchuu/fuwa-focus ~/fuwa-focus

## 2a. Just try it

    nix run ~/fuwa-focus

## 2b. Install it with your system (recommended)

In `nix-config/flake.nix`, add the input and the module:

```nix
{
  inputs = {
    nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";

    fuwa-focus = {
      url = "path:/home/novuchuu/fuwa-focus";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = inputs: {
    nixosConfigurations.dango = inputs.nixpkgs.lib.nixosSystem {
      system = "x86_64-linux";
      modules = [
        ./configuration.nix
        inputs.fuwa-focus.nixosModules.default
        { programs.fuwa-focus.enable = true; }
      ];
    };
  };
}
```

Then rebuild as usual:

    sudo nixos-rebuild switch --flake /etc/nixos#dango

Fuwa Focus then shows up in your launcher (fuzzel) and as the command `fuwa-focus`.

`path:` points at your local clone, so `sudo` never needs your GitHub login. If you'd rather not open the sync
ports, use `{ programs.fuwa-focus = { enable = true; openFirewall = false; }; }`.

## Updating

    cd ~/fuwa-focus && git pull
    cd /etc/nixos && sudo nix flake update fuwa-focus
    sudo nixos-rebuild switch --flake /etc/nixos#dango

## Without the module

`nix profile install ~/fuwa-focus` installs it for your user only. Sync with the phone then needs the ports open
yourself: TCP 47321 and UDP 47322 in `networking.firewall`.

## If the window is blank

The package turns off WebKitGTK's DMA-BUF renderer by default, which fixes the blank window many NVIDIA cards get.
If you still see nothing, try `WEBKIT_DISABLE_COMPOSITING_MODE=1 fuwa-focus`. If it works, add that to the
module's package with an override, or tell whoever maintains this repo.

## What differs from Windows

The music strip (controls for whatever is playing) and "Apps during focus" tracking only work on Windows; on
Linux they stay empty. Settings → Updates doesn't appear; update with the steps above.
