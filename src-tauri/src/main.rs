// Oculta la consola en Windows release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    gestprop_lib::run()
}
