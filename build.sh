#!/bin/bash

# Build script for Paragraph Translator extension
# Usage: ./build.sh chrome|firefox

set -e

TARGET=${1:-chrome}
DIST_DIR="dist"
SRC_DIR="$(pwd)"

echo "Building for: $TARGET"

# Clean dist directory
rm -rf "$DIST_DIR"
mkdir -p "$DIST_DIR/$TARGET"

# Copy common files
cp -r background "$DIST_DIR/$TARGET/"
cp -r content "$DIST_DIR/$TARGET/"
cp -r options "$DIST_DIR/$TARGET/"
cp -r popup "$DIST_DIR/$TARGET/"
cp -r icons "$DIST_DIR/$TARGET/"
cp -r utils "$DIST_DIR/$TARGET/"
cp README.md "$DIST_DIR/$TARGET/"

# Copy appropriate manifest
if [ "$TARGET" = "chrome" ]; then
    cp manifest_chrome.json "$DIST_DIR/$TARGET/manifest.json"
    EXTENSION_FILE="translate_plugin_chrome.zip"
elif [ "$TARGET" = "firefox" ]; then
    cp manifest_firefox.json "$DIST_DIR/$TARGET/manifest.json"
    EXTENSION_FILE="translate_plugin_firefox.xpi"
else
    echo "Unknown target: $TARGET (use 'chrome' or 'firefox')"
    exit 1
fi

# Create package
cd "$DIST_DIR/$TARGET"
zip -r "../$EXTENSION_FILE" *
cd "$SRC_DIR"

echo "Done! Package created: $DIST_DIR/$EXTENSION_FILE"
echo "Extension files in: $DIST_DIR/$TARGET/"