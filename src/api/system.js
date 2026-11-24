// GENERATED from electron/preload.js by scripts/generate-renderer-api.js. Do not edit by hand.
// Resilience & Central Nervous Backbone Engine; High-Performance Load Balancer Diagnostics & Multi-Worker Engine; Multi-Terminal LAN Hub & Server Engine
import { bridgeMethod } from './bridge.js';

export const getSystemBackboneHealth = bridgeMethod('getSystemBackboneHealth');
export const getLoadBalancerDiagnostics = bridgeMethod('getLoadBalancerDiagnostics');
export const getLanStatus = bridgeMethod('getLanStatus');
export const getLanLocalIps = bridgeMethod('getLanLocalIps');
export const startLanServer = bridgeMethod('startLanServer');
export const stopLanServer = bridgeMethod('stopLanServer');
export const openLanFirewall = bridgeMethod('openLanFirewall');
export const testLanConnection = bridgeMethod('testLanConnection');
export const autoDiscoverLanServers = bridgeMethod('autoDiscoverLanServers');
export const getLanRealtimeStatus = bridgeMethod('getLanRealtimeStatus');
export const onLanRealtimeEvent = bridgeMethod('onLanRealtimeEvent');
