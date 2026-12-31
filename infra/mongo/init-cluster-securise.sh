#!/bin/sh
# Production : ajoute les shards, active le sharding et crée le compte limité de l'application.
set -eu
URI="mongodb://mongos:27017/admin"
until mongosh "$URI" --quiet --eval 'quit(db.auth("root", process.env.MONGO_ROOT_PASSWORD).ok ? 0 : 1)' >/dev/null 2>&1; do sleep 2; done

mongosh "$URI" --quiet --eval '
  db.auth("root", process.env.MONGO_ROOT_PASSWORD);
  const connus = db.adminCommand({ listShards: 1 }).shards.map((shard) => shard._id);
  if (!connus.includes("shard1RS")) sh.addShard("shard1RS/shard1a:27018,shard1b:27018,shard1c:27018");
  if (!connus.includes("shard2RS")) sh.addShard("shard2RS/shard2a:27018,shard2b:27018,shard2c:27018");
  if (!db.getSiblingDB("config").databases.findOne({ _id: "g08_tourisme" })) sh.enableSharding("g08_tourisme");
  sh.shardCollection("g08_tourisme.visites", { visiteurId: "hashed" });

  const roles = [{ role: "readWrite", db: "g08_tourisme" }, { role: "clusterMonitor", db: "admin" }];
  const pwd = process.env.MONGO_APP_PASSWORD;
  if (db.getUser("tourisme")) db.updateUser("tourisme", { pwd, roles });
  else db.createUser({ user: "tourisme", pwd, roles });
'
echo "Cluster prêt."
