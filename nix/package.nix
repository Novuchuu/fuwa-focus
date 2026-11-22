# Fuwa Focus for Linux (NixOS), built from this repository's source.
# Used by ../flake.nix; `nix build` in the repository root builds it.
{
  lib,
  rustPlatform,
  cargo-tauri,
  nodejs,
  importNpmLock,
  pkg-config,
  wrapGAppsHook3,
  glib-networking,
  openssl,
  webkitgtk_4_1,
  gst_all_1,
}:

let
  app = ../app;
in
rustPlatform.buildRustPackage (finalAttrs: {
  pname = "fuwa-focus";
  version = (lib.importJSON (app + "/package.json")).version;

  # Only what the desktop build needs: no art sources, prototypes or the Android project.
  src = lib.fileset.toSource {
    root = app;
    fileset = lib.fileset.difference app (
      lib.fileset.unions (
        map lib.fileset.maybeMissing [
          (app + "/art-source")
          (app + "/prototype")
          (app + "/node_modules")
          (app + "/build")
          (app + "/.svelte-kit")
          (app + "/src-tauri/target")
          (app + "/src-tauri/gen/android")
        ]
      )
    );
  };

  # Every Rust crate is pinned by Cargo.lock and every npm package by package-lock.json (with its integrity
  # hash), so no extra hashes have to be kept up to date here.
  cargoLock.lockFile = app + "/src-tauri/Cargo.lock";
  npmDeps = importNpmLock { npmRoot = finalAttrs.src; };

  cargoRoot = "src-tauri";
  buildAndTestSubdir = finalAttrs.cargoRoot;

  nativeBuildInputs = [
    cargo-tauri.hook # runs `cargo tauri build`, which first runs `npm run build` for the interface
    nodejs
    importNpmLock.npmConfigHook
    pkg-config
    wrapGAppsHook3
  ];

  buildInputs = [
    glib-networking # HTTPS inside the web view
    openssl
    webkitgtk_4_1
    # Sound (chimes, background sounds, voice notes) and video in notes play through GStreamer.
    gst_all_1.gstreamer
    gst_all_1.gst-plugins-base
    gst_all_1.gst-plugins-good
    gst_all_1.gst-plugins-bad
    gst_all_1.gst-libav
  ];

  # WebKitGTK's DMA-BUF renderer shows a blank window on many NVIDIA setups. Off by default; run with
  # WEBKIT_DISABLE_DMABUF_RENDERER=0 to turn it back on.
  preFixup = ''
    gappsWrapperArgs+=(--set-default WEBKIT_DISABLE_DMABUF_RENDERER 1)
  '';

  # The Rust tests open local network sockets for the sync tests; they run on the development PC instead.
  doCheck = false;

  meta = {
    description = "Focus timer and habit tracker with a companion who reacts to your sessions";
    homepage = "https://github.com/Novuchuu/fuwa-focus";
    license = lib.licenses.mit;
    mainProgram = "fuwa-focus";
    platforms = lib.platforms.linux;
  };
})
