#!/bin/sh
set -eu

MONGOS_URI="mongodb://mongos:27017/admin"

wait_for_ping() {
  uri="$1"
  until mongosh "$uri" --quiet --eval 'quit(db.adminCommand({ping: 1}).ok ? 0 : 1)' >/dev/null 2>&1; do
    sleep 2
  done
}

init_replica_set() {
  name="$1"
  seed="$2"
  members="$3"
  options="$4"

  wait_for_ping "$seed"
  mongosh "$seed" --quiet --eval \
    "try { rs.conf(); } catch (e) { rs.initiate({_id: '$name', $options members: $members}); }"
}

wait_for_primary() {
  uri="$1"
  until mongosh "$uri" --quiet --eval \
    'quit(rs.status().members.some((member) => member.stateStr === "PRIMARY") ? 0 : 1)' \
    >/dev/null 2>&1; do
    sleep 2
  done
}

init_replica_set \
  "cfgRS" \
  "mongodb://configsvr1:27019/admin" \
  '[{_id: 0, host: "configsvr1:27019"}, {_id: 1, host: "configsvr2:27019"}, {_id: 2, host: "configsvr3:27019"}]' \
  "configsvr: true,"
wait_for_primary "mongodb://configsvr1:27019/admin"

init_replica_set \
  "shard1RS" \
  "mongodb://shard1a:27018/admin" \
  '[{_id: 0, host: "shard1a:27018"}, {_id: 1, host: "shard1b:27018"}, {_id: 2, host: "shard1c:27018"}]' \
  ""
wait_for_primary "mongodb://shard1a:27018/admin"

init_replica_set \
  "shard2RS" \
  "mongodb://shard2a:27018/admin" \
  '[{_id: 0, host: "shard2a:27018"}, {_id: 1, host: "shard2b:27018"}, {_id: 2, host: "shard2c:27018"}]' \
  ""
wait_for_primary "mongodb://shard2a:27018/admin"
wait_for_ping "$MONGOS_URI"

mongosh "$MONGOS_URI" --quiet --eval '
  const knownShards = db.adminCommand({ listShards: 1 }).shards.map((shard) => shard._id);
  if (!knownShards.includes("shard1RS")) {
    sh.addShard("shard1RS/shard1a:27018,shard1b:27018,shard1c:27018");
  }
  if (!knownShards.includes("shard2RS")) {
    sh.addShard("shard2RS/shard2a:27018,shard2b:27018,shard2c:27018");
  }

  const tourismeDb = db.getSiblingDB("config");
  if (!tourismeDb.databases.findOne({ _id: "g08_tourisme" })) {
    sh.enableSharding("g08_tourisme");
  }
  // Clé hachée : les visites se répartissent sur les deux shards et
  // l historique d un visiteur reste lisible sur un seul.
  sh.shardCollection("g08_tourisme.visites", { visiteurId: "hashed" });
'
