#!/bin/sh
# Copies the backup files of the extension from Downloads to a permanent folder (macOS).
# Only copies, never deletes: files removed from Downloads stay in the target.
#
#   dev/backup-copy.sh            copy once
#   dev/backup-copy.sh install    run in the background (new file, login, every 30 minutes)
#   dev/backup-copy.sh uninstall  stop the background job, copied files stay
#
# macOS blocks Downloads and Documents for plain background scripts. The job therefore starts a tiny app,
# which macOS asks about once ("ForgeHammer Backup" would like to access ...) instead of giving sh full access.
set -u

SOURCE="$HOME/Downloads"
TARGET="${FH_BACKUP_TARGET:-$HOME/Documents/ForgeHammer-Backup}"
LABEL="com.forgehammer.backup-copy"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
APP="$HOME/Library/Application Support/ForgeHammer/ForgeHammer Backup.app"
LOG="$HOME/Library/Logs/$LABEL.log"
SCRIPT="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"

copy_files() {
	mkdir -p "$TARGET" || return 1
	# without access to Downloads the globs below would just be empty
	ls "$SOURCE" >/dev/null || return 1
	failed=0
	# daily files of the extension and files saved by hand
	for file in "$SOURCE"/ForgeHammer-Backup/*.json "$SOURCE"/ForgeHammer-Backup/*.zip "$SOURCE"/ForgeHammer-*.json; do
		[ -s "$file" ] || continue
		copy="$TARGET/$(basename "$file")"
		[ -e "$copy" ] && [ ! "$file" -nt "$copy" ] && continue
		# temporary name first, so an aborted copy never replaces a good file
		if cp -p "$file" "$copy.tmp" && mv -f "$copy.tmp" "$copy"; then
			echo "$(date '+%Y-%m-%d %H:%M:%S') $(basename "$file")"
		else
			failed=1
		fi
	done
	return $failed
}

case "${1:-copy}" in
copy)
	copy_files
	;;
install)
	mkdir -p "$(dirname "$PLIST")" "$(dirname "$APP")"
	rm -rf "$APP"
	osacompile -o "$APP" -e "do shell script \"/bin/sh \" & quoted form of \"$SCRIPT\" & \" >> \" & quoted form of \"$LOG\" & \" 2>&1 || true\"" || exit 1
	plutil -replace CFBundleIdentifier -string "$LABEL" "$APP/Contents/Info.plist"
	plutil -replace LSUIElement -bool true "$APP/Contents/Info.plist"
	for folder in Downloads Documents; do
		plutil -replace "NS${folder}FolderUsageDescription" -string "Copies the Forge Hammer backup files from Downloads to Documents." "$APP/Contents/Info.plist"
	done
	codesign --force --sign - "$APP" || exit 1
	cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key><string>$LABEL</string>
	<key>ProgramArguments</key><array><string>$APP/Contents/MacOS/applet</string></array>
	<key>WatchPaths</key><array><string>$SOURCE/ForgeHammer-Backup</string></array>
	<key>StartInterval</key><integer>1800</integer>
	<key>RunAtLoad</key><true/>
	<key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF
	launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null
	launchctl bootstrap "gui/$(id -u)" "$PLIST" && echo "Installed: $TARGET"
	;;
uninstall)
	launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null
	rm -f "$PLIST"
	rm -rf "$APP"
	echo "Removed, files stay in $TARGET"
	;;
*)
	echo "Usage: $0 [copy|install|uninstall]" >&2
	exit 2
	;;
esac
