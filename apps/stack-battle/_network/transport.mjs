// The browser keeps one temporary identity per lobby. DHT advertisements
// and relay reservations run only when incoming challenges are enabled.
import {createLibp2p} from 'libp2p';
import {webTransport} from '@libp2p/webtransport';
import {webSockets} from '@libp2p/websockets';
import {webRTC,webRTCDirect} from '@libp2p/webrtc';
import {circuitRelayTransport} from '@libp2p/circuit-relay-v2';
import {identify} from '@libp2p/identify';
import {ping} from '@libp2p/ping';
import {kadDHT,removePrivateAddressesMapper} from '@libp2p/kad-dht';
import {noise} from '@libp2p/noise';
import {yamux} from '@libp2p/yamux';
import {CID} from 'multiformats/cid';
import {isPrivate} from '@libp2p/utils';
import {multiaddr} from '@multiformats/multiaddr';

export {multiaddr};
export async function createPeer(receive,local=new Set()) {
  let node;
  const transports=[webSockets(),circuitRelayTransport()];
  const listen=receive?['/p2p-circuit','/p2p-circuit']:[];
  if (typeof WebTransport!=='undefined') transports.unshift(webTransport());
  if (typeof RTCPeerConnection!=='undefined') {
    transports.push(webRTCDirect(),webRTC());
    if (receive) listen.push('/webrtc');
  }
  const services={identify:identify(),ping:ping({runOnLimitedConnection:true})};
  // Search-only players can read the DHT when the HTTP index is stale.
  // They neither reserve a circuit nor publish a provider record.
  services.dht=kadDHT({
    clientMode:true,protocol:'/ipfs/kad/1.0.0',
    // A single lookup can return hundreds of routing contacts. Stop
    // probing additional contacts once there is a usable routing pool.
    // Addresses returned by findProviders still go directly to the lobby.
    peerInfoMapper(peer) {
      if (node && node.getConnections().length>=24 && !node.getConnections(peer.id).length)
        return {...peer,multiaddrs:[]};
      return removePrivateAddressesMapper(peer);
    },
    kBucketSize:12,alpha:4,disjointPaths:2,initialQuerySelfInterval:1500,
    routingTableUpdateQueueConcurrency:2,routingTableUpdateMaxQueueSize:16,pingNewContactConcurrency:2,
    networkDialTimeout:{minTimeout:1150,maxTimeout:3200},
    pingNewContactTimeout:{minTimeout:1050,maxTimeout:3100},onPeerConnectTimeout:3400
  });
  node=await createLibp2p({addresses:{listen},transports,connectionEncrypters:[noise()],
    connectionGater:{denyDialMultiaddr(addr) {
      const str=addr.toString();
      if (local.has(str)) return false;
      return isPrivate(addr) || (/\/ws(?:\/|$)/.test(str) && !str.includes('/tls/ws'));
    }},
    streamMuxers:[yamux()],services,
    // Leave room for game streams and incoming challenges during DHT bursts.
    connectionManager:{maxConnections:48,maxParallelDials:8,addressDialTimeout:3800},
    // The game checks its own incoming traffic. A single missed background
    // ping (or a simultaneous RTT measurement) must not tear down a match.
    connectionMonitor:{pingInterval:20000,abortConnectionOnPingFailure:false}});
  return node;
}

// Same public IPFS bootstrap identities as go-libp2p-kad-dht. Resolve the
// current addresses and rotating WebTransport certificate hashes at runtime.
const bootstrap=[
  'QmNnooDu7bfjPFoTZYxMNLWUQJyrVwtbZg5gBMjTezGAJN',
  'QmQCU2EcMqAqQPR2i9bChDtGNJchTbq5TbXJJ16u19uLTa',
  'QmbLHAnMoJPWSCR5Zhtx6BHJX9KiKNN6tpvbUcqanj75Nb',
  'QmcZf59bWwK5XFi76CZX8cbJ4BhTzzA3gU1ZjYZcYW3dwt'
];
async function bootstrapDHT(node,signal) {
  await Promise.allSettled(bootstrap.map(async id=>{
    try {
      const req=await fetch('https://delegated-ipfs.dev/routing/v1/peers/'+id,{
        headers:{Accept:'application/json'},credentials:'omit',referrerPolicy:'no-referrer',
        signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])
      });
      const record=(await req.json()).Peers.find(p=>p.ID===id);
      const routes=record.Addrs.filter(a=>a.includes('/webtransport/')||a.endsWith('/wss')||a.endsWith('/tls/ws'));
      if (routes.length) return await node.dial(routes.map(a=>multiaddr(a+'/p2p/'+id)),{
        signal:AbortSignal.any([signal,AbortSignal.timeout(7500)])
      });
    } catch { /* The HTTP index can be unavailable on a given network. */ }
    if (!signal.aborted) await node.dial(multiaddr('/dnsaddr/bootstrap.libp2p.io/p2p/'+id),{
      signal:AbortSignal.any([signal,AbortSignal.timeout(5500)])
    });
  }));
}

export async function* findPeers(node,key,signal) {
  if (!node.services.dht.routingTable.size) await bootstrapDHT(node,signal);
  if (signal.aborted) return;
  const cid=CID.parse(key);
  for await (const event of node.services.dht.findProviders(cid,{signal})) {
    if (event.name!=='PROVIDER') continue;
    for (const peer of event.providers) {
      if (peer.id.equals(node.peerId)) continue;
      yield {ID:peer.id.toString(),Addrs:peer.multiaddrs.map(a=>a.toString())};
    }
  }
}

export async function advertise(node,key,signal) {
  if (!node.getMultiaddrs().length || !node.services.dht.routingTable.size) {
    await bootstrapDHT(node,signal);
  }
  for (let i=0;i<24 && !signal.aborted && !node.getMultiaddrs().length;i++)
    await new Promise(resolve=>setTimeout(resolve,800));
  if (signal.aborted || !node.getMultiaddrs().length) return false;
  let published=false;
  for await (const event of node.services.dht.provide(CID.parse(key),{signal})) {
    if (event.name==='PEER_RESPONSE' && event.messageName==='ADD_PROVIDER') published=true;
  }
  return published;
}
