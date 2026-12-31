#!/bin/sh
# Production : initialise un replica set et crée son compte root.
# Ce conteneur partage le réseau du premier membre : MongoDB n'autorise la création
# du premier compte que depuis localhost. Relancé ensuite, le script ne change rien.
set -eu
URI="mongodb://localhost:$PORT_MEMBRE/admin"

if mongosh "$URI" --quiet --eval 'quit(db.auth("root", process.env.MONGO_ROOT_PASSWORD).ok ? 0 : 1)' >/dev/null 2>&1; then
  echo "$NOM_REPLICA est déjà prêt."
  exit 0
fi
mongosh "$URI" --quiet --eval '
  const membres = process.env.MEMBRES.split(",").map((host, i) => ({ _id: i, host, priority: i === 0 ? 2 : 1 }));
  try {
    rs.initiate({ _id: process.env.NOM_REPLICA, ...(process.env.CONFIGSVR === "1" && { configsvr: true }), members: membres });
  } catch (e) {
    if (!/already initialized/i.test(e.message)) throw e;
  }
  for (let i = 0; i < 90 && !db.hello().isWritablePrimary; i++) sleep(1000);
  db.createUser({ user: "root", pwd: process.env.MONGO_ROOT_PASSWORD, roles: ["root"] });
'
echo "$NOM_REPLICA est prêt."
