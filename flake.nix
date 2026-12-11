{
  description = "Citation core shared by Due Credit and its sibling Obsidian plugins";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs =
    {
      self,
      nixpkgs,
      flake-utils,
      ...
    }:
    flake-utils.lib.eachDefaultSystem (
      system:
      let
        pkgs = import nixpkgs { inherit system; };
        package = builtins.fromJSON (builtins.readFile ./package.json);

        # The pandoc the tests pin, 3.13 (TESTED_PANDOC in
        # src/core/installed.ts): pandoc's own static build, since nixpkgs
        # has an older one. On Linux, where CI runs.
        native =
          {
            x86_64-linux = {
              arch = "amd64";
              hash = "sha256-OKozsyWivJakw5QJYxIS21VwL1ZCULzb6tGAs79kY4k=";
            };
            aarch64-linux = {
              arch = "arm64";
              hash = "sha256-IeHUugm9CzNFkNIEWA/U9mKbIb5KtqMrJsyYmC6eDGg=";
            };
          }
          .${system} or null;
        # On a Mac, nixpkgs' pandoc, so nix develop works there. It may be
        # older than the pin, and a few citeproc expectations can then differ.
        pandoc =
          if native == null then
            pkgs.pandoc
          else
            pkgs.stdenvNoCC.mkDerivation {
              pname = "pandoc";
              version = "3.13";
              src = pkgs.fetchurl {
                url = "https://github.com/jgm/pandoc/releases/download/3.13/pandoc-3.13-linux-${native.arch}.tar.gz";
                inherit (native) hash;
              };
              installPhase = ''
                mkdir -p $out/bin
                cp bin/pandoc $out/bin/
              '';
            };
      in
      {
        # Nothing to build: plugins bundle the source. The check is the type
        # check, the lint and the tests, against the pinned pandoc.
        checks.default = pkgs.buildNpmPackage {
          pname = package.name;
          inherit (package) version;
          src = ./.;
          # Update with: nix run nixpkgs#prefetch-npm-deps -- package-lock.json
          npmDepsHash = "sha256-PnrTJ8xsIchv/HE2HarOc28ClhQXXCz/eTeTHAHdEiY=";
          nodejs = pkgs.nodejs_24;
          nativeBuildInputs = [ pandoc ];
          buildPhase = ''
            runHook preBuild
            npm run typecheck
            npm run lint
            npm test
            runHook postBuild
          '';
          installPhase = "touch $out";
        };

        devShells.default = pkgs.mkShell {
          buildInputs = [
            pkgs.nodejs_24
            pandoc
          ];
        };
      }
    );
}
