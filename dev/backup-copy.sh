#!/bin/sh
# Copies the backup files of the extension from Downloads to a permanent folder and from there to iCloud Drive (macOS).
# Only adds files, never deletes or replaces one: files removed from Downloads stay, and a changed file with the same
# name is stored next to the old one.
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
# FH_BACKUP_CLOUD="" switches the second copy off
CLOUD="${FH_BACKUP_CLOUD-$HOME/Library/Mobile Documents/com~apple~CloudDocs/ForgeHammer-Backup}"
LABEL="com.forgehammer.backup-copy"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
APP="$HOME/Library/Application Support/ForgeHammer/ForgeHammer Backup.app"
LOG="$HOME/Library/Logs/$LABEL.log"
SCRIPT="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"

# copy_new FILE FOLDER: copies FILE unless FOLDER already has it. Never replaces a file: if the name is taken by other
# content, the copy gets the time of the file added (de1-2026-12-18.json -> de1-2026-12-18_190110.json).
copy_new() {
	file="$1"
	name="$(basename "$file")"
	copy="$2/$name"
	number=1
	while [ -e "$copy" ]; do
		# cp -p keeps the time, so equal times mean the same file and the content need not be read
		[ ! "$file" -nt "$copy" ] && [ ! "$file" -ot "$copy" ] && return 0
		cmp -s "$file" "$copy" && return 0
		stamp="$(date -r "$file" '+%Y%m%d-%H%M%S')"
		[ $number -gt 1 ] && stamp="${stamp}_$number"
		copy="$2/${name%.*}_$stamp.${name##*.}"
		number=$((number + 1))
	done
	# temporary name first and compared, so an aborted copy never looks like a good file
	if cp -p "$file" "$copy.tmp" && cmp -s "$file" "$copy.tmp" && mv -n "$copy.tmp" "$copy" && [ ! -e "$copy.tmp" ]; then
		echo "$(date '+%Y-%m-%d %H:%M:%S') $3$(basename "$copy")"
	else
		echo "$(date '+%Y-%m-%d %H:%M:%S') FAILED $3$name"
		return 1
	fi
}

# copy_auto FROM TO: the automatic backups, kept in their own subfolder so they can be cleaned up by hand
copy_auto() {
	auto_failed=0
	for file in "$1"/auto/*.zip; do
		[ -s "$file" ] || continue
		mkdir -p "$2/auto" || return 1
		copy_new "$file" "$2/auto" "$3auto/" || auto_failed=1
	done
	return $auto_failed
}

copy_files() {
	mkdir -p "$TARGET" || return 1
	failed=0
	# without access to Downloads the globs below would just be empty
	ls "$SOURCE" >/dev/null || failed=1
	# backup files of the extension and files saved by hand
	for file in "$SOURCE"/ForgeHammer-Backup/*.json "$SOURCE"/ForgeHammer-Backup/*.zip "$SOURCE"/ForgeHammer-*.json; do
		[ -s "$file" ] || continue
		copy_new "$file" "$TARGET" "" || failed=1
	done
	copy_auto "$SOURCE/ForgeHammer-Backup" "$TARGET" "" || failed=1

	# second copy outside this Mac, only if iCloud Drive is set up; its source is the complete folder in Documents
	[ -n "$CLOUD" ] && [ -d "$(dirname "$CLOUD")" ] || return $failed
	mkdir -p "$CLOUD" || return 1
	for file in "$TARGET"/*.json "$TARGET"/*.zip; do
		[ -s "$file" ] || continue
		copy_new "$file" "$CLOUD" "iCloud: " || failed=1
	done
	copy_auto "$TARGET" "$CLOUD" "iCloud: " || failed=1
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
