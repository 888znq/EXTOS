"use strict";
// FIRST-RUN DEFAULTS ONLY.
// Once you change anything on the bottom bar, the bar's values are saved and restored on every restart,
// and they win over this file. This file is used (a) the very first time the bot runs with nothing saved,
// and (b) when you send reset_settings (restores everything below).
module.exports = {
  scan: {
    minC: 30,          // cycle min, seconds (15-900)
    maxC: 30,          // cycle max, seconds (15-900, at most 300 above min)
    scanInt: 30,       // scan interval, seconds (5-600)
    ssMin: 1440,       // session, minutes: 10,15,20,30,60,120,180,240,360,480,720,1440
    r0Only: false      // true or false
  },
  trade: {
    autoTrade: true,   // false = scan only
    stake: 1,          // trade amount in $ (minimum 0.35)
    pairs: ["1HZ10V", "1HZ15V", "1HZ25V", "1HZ30V", "1HZ50V", "1HZ75V", "1HZ90V", "1HZ100V"], // pairs allowed to trade
    minDuration: 15,   // skip a trade with fewer seconds left than this
    signalMaxAge: 25,  // skip a signal older than this many seconds
    maxLoss: 0         // daily loss limit in $, 0 = no limit
  }
};
