# Fuwa Focus for Linux (NixOS). Builds from this repo's `app/` tree with fuwa-core as a sibling checkout.
{
  lib,
  stdenv,
  rustPlatform,
  cargo-tauri,
  nodejs,
  importNpmLock,
  pkg-config,
  wrapGAppsHook3,
  openssl,
  fuwaCore,
  fuwaSyncd,
  tauriLinuxDeps,
  gst_all_1,
}:

let
  app = ../app;
in
rustPlatform.buildRustPackage (finalAttrs: {
  pname = "fuwa-focus";
  version = (lib.importJSON (app + "/package.json")).version;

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

  cargoLock.lockFile = app + "/src-tauri/Cargo.lock";
  npmDeps = importNpmLock { npmRoot = finalAttrs.src; };

  cargoRoot = "src-tauri";
  buildAndTestSubdir = finalAttrs.cargoRoot;

  # Nix manages updates; omit the Tauri self-updater (Windows release builds keep default features).
  cargoBuildNoDefaultFeatures = true;

  nativeBuildInputs = [
    cargo-tauri.hook
    nodejs
    importNpmLock.npmConfigHook
    pkg-config
    wrapGAppsHook3
  ];

  buildInputs =
    tauriLinuxDeps
    ++ [
      gst_all_1.gstreamer
      gst_all_1.gst-plugins-base
      gst_all_1.gst-plugins-good
      gst_all_1.gst-plugins-bad
      gst_all_1.gst-libav
    ];

  # `path = "../../../fuwa-core/rust"` and `@fuwa/core` → `../../fuwa-core/src` need a real sibling tree.
  postUnpack = ''
    layout="$TMPDIR/fuwa-layout"
    mkdir -p "$layout/fuwa-focus"
    mv source "$layout/fuwa-focus/app"
    cp -r ${fuwaCore} "$layout/fuwa-core"
    sourceRoot="$layout/fuwa-focus/app"
    cd "$sourceRoot"
  '';

  preBuild = ''
    runHook preBuildSyncd
    # Vite resolves @fuwa/core from ../../fuwa-core/src; peer deps live in the app lock (GitHub CI runs npm ci in both trees).
    chmod u+w ../../fuwa-core
    ln -sfn "$(pwd)/node_modules" ../../fuwa-core/node_modules
  '';

  preBuildSyncd = ''
    host="$(rustc -vV | sed -n 's/^host: //p')"
    mkdir -p src-tauri/binaries
    install -m755 ${fuwaSyncd}/bin/fuwa-syncd "src-tauri/binaries/fuwa-syncd-$host"
  '';

  # WebKitGTK DMA-BUF + NVIDIA hybrids: blank window unless disabled (also see tauri hook's __NV_DISABLE_EXPLICIT_SYNC).
  preFixup = ''
    gappsWrapperArgs+=(--set-default WEBKIT_DISABLE_DMABUF_RENDERER 1)
  '';

  doCheck = false;

  meta = {
    description = "Focus timer and habit tracker with a companion who reacts to your sessions";
    homepage = "https://github.com/Novuchuu/fuwa-focus";
    license = lib.licenses.mit;
    mainProgram = "fuwa-focus";
    platforms = lib.platforms.linux;
  };
})