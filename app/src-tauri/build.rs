fn main() {
    // The public updater key is compiled in from the environment. A change must rebuild this crate.
    println!("cargo:rerun-if-env-changed=TAURI_SIGNING_PUBLIC_KEY");
    tauri_build::build()
}
