#!/bin/bash
# MongoDB exige un fichier clé lisible par lui seul : le secret monté est recopié avec les bons droits.
set -eu
install -m 400 -o mongodb -g mongodb /run/secrets/mongo_keyfile /tmp/mongo-keyfile
exec docker-entrypoint.sh "$@" --keyFile /tmp/mongo-keyfile
