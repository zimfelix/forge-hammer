#!/bin/sh
# Triggers the dev auto reload: extension + game tab reload in Brave.
cd "$(dirname "$0")" && uuidgen > reload-stamp.txt && echo "Reload ausgelöst"
