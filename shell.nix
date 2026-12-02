{ pkgs ? import <nixpkgs> { config.allowUnfree = true; }}:

pkgs.mkShell {
	allowUnfree = true;
	buildInputs = with pkgs; [
		android-studio
		ionic-cli
    nodejs_22
	];

	shellHook = ''
    export CAPACITOR_ANDROID_STUDIO_PATH="/nix/store/5c1jbjhc2p0lmdpghisywy4k05dcxn4j-android-studio-unwrapped-2025.3.4.7/bin/studio.sh"
		echo "Entered nix shell with android studio and ionic-cli"
	'';
}
