/**
 * Recursive Idle - Game state and formula logic
 * Production: x += [(a*b)*r]^d with prestige layers (pointers, call stack, root access)
 * Dylan Cowell
 */
(function ($) {
  'use strict';

  var SAVE_KEY = 'recursiveIdle_save';
  var SAVE_VERSION = 1;
  var AUTO_SAVE_INTERVAL_MS = 5000;

  // --- Round prestige to nearest 0.01 ---
  function roundPrestige(value) {
    return Math.round(value * 100) / 100;
  }

  // --- Prestige cost scaling: cost for n-th unit = base * mult^(n-1). You can wait to reset for more. ---
  var PRESTIGE = {
    pointers:    { costResource: 'points',    baseCost: 1e9,  costMultiplier: 4.45 },
    callStack:   { costResource: 'pointers',  baseCost: 1000,    costMultiplier: 1.5 },
    rootAccess:  { costResource: 'callStack', baseCost: 1000,    costMultiplier: 2 }
  };

  // --- Game state ---
  var state = {
    points: 0,
    a: 1, // upgrade 1
    b: 1,
    r: 1,
    d: 1, // upgrade 4
    p: 1, // compiler upgrade 1
    compilerUpgrade2: 0,
    compilerUpgrade3: 1,
    compilerUpgrade4: 1, //compiler upgrade4 
    stackUpgrade1: 1,// stack upgrade 1
    stackUpgrade2: 1,
    stackUpgrade3: 1,
    stackUpgrade4: 1, // stack upgrade 4
    kernelUpgrade1: 1,// kernel upgrade 1
    kernelUpgrade2: 1,
    kernelUpgrade3: 1,
    kernelUpgrade4: 1,// kernel upgrade 4
    pointers: 0,
    callStackExpansions: 0,
    rootAccess: 0,
    lastTick: Date.now()
  };

  // --- Prestige: pointer multiplier (p) for production; call stack boosts upgrades; root access boosts pointer gain ---
  function effectivePointerMultiplier() {
    return 1 + (0.1 * effectiveP) * state.pointers; // +10% production per pointer (variable p)
  }

  // --- upgrade base costs (next level cost); effect per level ---
  var upgradesBaseCosts = { 
    a: 10, // points
    b: 100, 
    r: 1000, 
    d: 10000, //cost points
    p: 5, // cost pointers 
    compilerUpgrade2: 10,
    compilerUpgrade3: 10,
    compilerUpgrade4: 10, //cost pointers 
    stackUpgrade1: 1,// cost call stack expansions
    stackUpgrade2: 1,
    stackUpgrade3: 1,
    stackUpgrade4: 1, // cost call stack expansions
    kernelUpgrade1: 1,// cost root accesses
    kernelUpgrade2: 1,
    kernelUpgrade3: 1,
    kernelUpgrade4: 1,// cost root accesses
  };
  //upgrades cost multipliers
  var upgradesCostMultipliers = {
    a: 1.18,
    b: 1.38,
    r: 2,
    d: 10,
    p: 2, 
    compilerUpgrade2: 10,
    compilerUpgrade3: 10,
    compilerUpgrade4: 10, 
    stackUpgrade1: 10,// cost call stack expansions
    stackUpgrade2: 10,
    stackUpgrade3: 10,
    stackUpgrade4: 10, // cost call stack expansions
    kernelUpgrade1: 10,// cost root accesses
    kernelUpgrade2: 10,
    kernelUpgrade3: 10,
    kernelUpgrade4: 10,// cost root accesses
  };
  // upgrades levels
  var levels = {
    a: 0,
    b: 0,
    r: 0, 
    d: 0,
    p: 0, 
    compilerUpgrade2: 0,
    compilerUpgrade3: 0,
    compilerUpgrade4: 0,
    stackUpgrade1: 0,
    stackUpgrade2: 0,
    stackUpgrade3: 0,
    stackUpgrade4: 0, 
    kernelUpgrade1: 0,
    kernelUpgrade2: 0,
    kernelUpgrade3: 0,
    kernelUpgrade4: 0,
  }; 

  // --- Root access boosts (per root): a +0.25 linear, b +10%, r +10%, d +5% ---
  function effectiveA() {
    return state.a;
  }
  function effectiveB() {
    return state.b;
  }
  function effectiveR() {
    return state.r;
  }
  function effectiveD() {
    return state.d;
  }
  function effectiveP(){
    return state.p;
  }


  // Production: [(a*b)*r]^d then * pointer multiplier
  function baseProduction() {
    var ab = effectiveA() * effectiveB();
    var abr = ab * effectiveR();
    return Math.pow(abr, effectiveD());
  }
  function productionPerSecond() {
    return baseProduction() * effectivePointerMultiplier(); // p × [(ab)×r]^d
  }

  // Cost in resource for n-th unit of a prestige currency: base * mult^(n-1)
  function costForPrestigeUnit(layerKey, n) {
    var cfg = PRESTIGE[layerKey];
    if (!cfg || n < 1) return Infinity;
    return cfg.baseCost * Math.pow(cfg.costMultiplier, n - 1);
  }
 
  // Max n such that you can afford n units (resource >= cost for n-th unit)
  function maxAffordablePrestige(layerKey) {
    var cfg = PRESTIGE[layerKey];
    var resource = 0;
    if (cfg.costResource === 'points') resource = state.points;
    else if (cfg.costResource === 'pointers') resource = state.pointers;
    else if (cfg.costResource === 'callStack') resource = state.callStackExpansions;
    if (resource < cfg.baseCost) return 0;
    var n = 1 + Math.floor(Math.log(resource / cfg.baseCost) / Math.log(cfg.costMultiplier));
    return Math.max(0, n);
  }
  // Gain from resetting: root access boosts pointer gain
  function gainFromPrestige(layerKey) {
    var n = maxAffordablePrestige(layerKey);
    if (n <= 0) return 0;
    if (layerKey === 'pointers')
      return roundPrestige(n * Math.pow(1.25, state.rootAccess));
    return n;
  }

  // --- Cost for next level of base upgrade (points) ---
  function costFor(upgradeId) {
    var lvl = levels[upgradeId] || 0;
    return Math.floor(upgradesBaseCosts[upgradeId] * Math.pow(upgradesCostMultipliers[upgradeId], lvl));
  }

  // --- Call stack expansions boost upgrade strength: a +0.25/stack, b/r +.1/stack, d +5%/stack ---
  // Base per purchase: a +1, b +1, r +0.5, d +0.1 (then call stack boost)
  function deltaA() {
    return 1 + 0.25 * state.callStackExpansions;
  }
  function deltaB() {
    return 1 + .1 * state.callStackExpansions;
  }
  function deltaR() {
    return 0.5 + .1 * state.callStackExpansions;
  }
  function deltaD() {
    var raw = 0.1 * Math.pow(1.05, state.callStackExpansions);
    return Math.round(raw * 100) / 100;
  }

  // --- Dynamic formula display: p on the outside, then [(a×b)×r]^d with current values ---
  function formatFormulaValue(x) {
    if (x >= 1000 || (x > 0 && x < 0.01)) return formatNumber(x);
    if (Math.floor(x) === x) return String(x);
    return Math.round(x * 100) / 100;
  }
  function innerFormulaWithValues() {
    return '[(' + formatFormulaValue(state.a) + '×' + formatFormulaValue(state.b) + ')×' + formatFormulaValue(state.r) + ']<sup>' + formatD(state.d) + '</sup>';
  }
  function fullFormulaWithValues() {
    var p = effectivePointerMultiplier();
    var inner = innerFormulaWithValues();
    if (p === 1) return inner;
    return formatFormulaValue(p) + ' × ' + inner;
  }
  function fullFormulaWithVars() {
    return 'p × [(a×b)×r]<sup>d</sup>';
  }

  // --- UI update: currency and formula ---
  function updateCurrency() {
    $('#points').text(formatNumber(state.points));
    $('#production').text(formatNumber(productionPerSecond()));
    $('#formula-preview').html(fullFormulaWithValues());
    $('#main-formula-box').html('formula → <strong>' + fullFormulaWithVars() + '</strong>  ⇒  ' + fullFormulaWithValues());
  }

  function formatNumber(n) {
    if (!isFinite(n) || n < 0) return '0';
    if (n >= 1e36) return n.toFixed(3);
    if (n >= 1e33) return (n / 1e33).toFixed(2) + 'Dc';
    if (n >= 1e30) return (n / 1e30).toFixed(2) + 'No';
    if (n >= 1e27) return (n / 1e27).toFixed(2) + 'Oc';
    if (n >= 1e24) return (n / 1e24).toFixed(2) + 'Sp';
    if (n >= 1e21) return (n / 1e21).toFixed(2) + 'Sx';
    if (n >= 1e18) return (n / 1e18).toFixed(2) + 'Qi';
    if (n >= 1e15) return (n / 1e15).toFixed(2) + 'Qa';
    if (n >= 1e12) return (n / 1e12).toFixed(2) + 'T';
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(2) + 'K';
    return Math.floor(n * 100) / 100;
  }

  function formatPrestige(n) {
    return n.toFixed(2);
  }
  function formatD(n) {
    if (n === Math.floor(n)) return String(Math.floor(n));
    return (Math.round(n * 100) / 100).toFixed(2);
  }

  // --- Recursion visual
  function buildRecursionVisual() {
    var d = Math.max(1, Math.min(state.d, 4));
    var inner = '';
    for (var i = d; i >= 0; i--) {
      i = Math.floor(i)
      var cls = i % 2 === 0 ? 'recursion-box red' : 'recursion-box blue';
      inner = '<div class="' + cls + '" data-depth="' + i + '">' +
        '<span class="depth-label">(' + i + ')</span>' +
        (inner ? inner : '') +
        '</div>';
    }
    $('#recursion-visual').html(inner);
    $('#recursion-depth').text('(' + formatD(state.d) + ')');
    $('#recursion-formula-text').html('(x=x+1)  ⇒  ' + fullFormulaWithVars());
  }

  // --- Prestige buttons: show gain and cost; enable when at least 1 unit affordable ---
  function updatePrestigeButtons() {
    var ptrN = maxAffordablePrestige('pointers');
    var ptrGain = gainFromPrestige('pointers');
    var ptrCost = ptrN > 0 ? costForPrestigeUnit('pointers', ptrN) : PRESTIGE.pointers.baseCost;
    $('.prestige-amount[data-currency="pointers"]').text(ptrN > 0 ? formatPrestige(ptrGain) : '0');
    $('.prestige-btn[data-layer="1"]')
      .toggleClass('disabled', ptrN < 1)
      .prop('disabled', ptrN < 1)
      .find('.prestige-cost').remove();
    if (ptrN >= 1) {
      $('.prestige-btn[data-layer="1"]').append('<span class="prestige-cost"> (cost: ' + formatNumber(ptrCost) + ' pts)</span>');
    }

    var csN = maxAffordablePrestige('callStack');
    $('.prestige-amount[data-currency="callStack"]').text(csN > 0 ? csN : '0');
    $('.prestige-btn[data-layer="2"]')
      .toggleClass('disabled', csN < 1)
      .prop('disabled', csN < 1)
      .find('.prestige-cost').remove();
    if (csN >= 1) {
      var csCost = costForPrestigeUnit('callStack', csN);
      $('.prestige-btn[data-layer="2"]').append('<span class="prestige-cost"> (cost: ' + formatNumber(csCost) + ' ptr)</span>');
    }

    var rootN = maxAffordablePrestige('rootAccess');
    $('.prestige-amount[data-currency="rootAccess"]').text(rootN > 0 ? rootN : '0');
    $('.prestige-btn[data-layer="3"]')
      .toggleClass('disabled', rootN < 1)
      .prop('disabled', rootN < 1)
      .find('.prestige-cost').remove();
    if (rootN >= 1) {
      var rootCost = costForPrestigeUnit('rootAccess', rootN);
      $('.prestige-btn[data-layer="3"]').append('<span class="prestige-cost"> (cost: ' + formatNumber(rootCost) + ' stack)</span>');
    }
  }

  // --- Upgrade cards: cost, effect, afford ---
  function updateUpgradeCards() {
    var upgrades = ['a', 'b', 'r', 'd', 'p'];
    upgrades.forEach(function (id) {
      var card = $('.upgrade-card[data-upgrade="' + id + '"]');
      var cost = costFor(id);
      card.find('.cost-value').text(formatNumber(cost));
      var effectText = id === 'd' ? formatD(state.d) : formatFormulaValue(state[id]);
      card.find('.effect-value').text(effectText);
      card.toggleClass('affordable', state.points >= cost);
      card.toggleClass('disabled', state.points < cost);
    });
  }

  // --- Tab switching ---
  $('.upgrade-tab').on('click', function () {
    var tab = $(this).data('tab');
    $('.upgrade-tab').removeClass('active');
    $('.upgrade-panel').removeClass('active');
    $(this).addClass('active');
    $('.upgrade-panel[data-panel="' + tab + '"]').addClass('active');
  });

  // --- Save / load (localStorage) ---
  function getStateForSave() {
    return {
      v: SAVE_VERSION,
      points: state.points,
      a: state.a, b: state.b, r: state.r, d: state.d,
      pointers: state.pointers,
      callStackExpansions: state.callStackExpansions,
      rootAccess: state.rootAccess,
      levels: { a: levels.a, b: levels.b, r: levels.r, d: levels.d },
      lastTick: state.lastTick
    };
  }
  function loadState() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (!data || data.v !== SAVE_VERSION) return;
      state.points = data.points != null ? data.points : state.points;
      state.a = data.a != null ? data.a : state.a;
      state.b = data.b != null ? data.b : state.b;
      state.r = data.r != null ? data.r : state.r;
      state.d = data.d != null ? data.d : state.d;
      state.pointers = data.pointers != null ? data.pointers : state.pointers;
      state.callStackExpansions = data.callStackExpansions != null ? data.callStackExpansions : state.callStackExpansions;
      state.rootAccess = data.rootAccess != null ? data.rootAccess : state.rootAccess;
      state.lastTick = data.lastTick != null ? data.lastTick : Date.now();
      if (data.levels) {
        levels.a = data.levels.a != null ? data.levels.a : 0;
        levels.b = data.levels.b != null ? data.levels.b : 0;
        levels.r = data.levels.r != null ? data.levels.r : 0;
        levels.d = data.levels.d != null ? data.levels.d : 0;
      }
    } catch (e) {
      console.warn('Recursive Idle: could not load save', e);
    }
  }
  function saveState() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(getStateForSave()));
    } catch (e) {
      console.warn('Recursive Idle: could not save', e);
    }
  }
  function resetGame() {
    state.points = 0;
    state.a = 1;
    state.b = 1;
    state.r = 1;
    state.d = 1;
    state.pointers = 0;
    state.callStackExpansions = 0;
    state.rootAccess = 0;
    levels = { a: 0, b: 0, r: 0, d: 0 };
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (e) {
      console.warn('Recursive Idle: could not clear save', e);
    }
    saveState();
    updateAll();
  }

  // --- Buy base upgrade ---
  $('.upgrade-card[data-upgrade]').on('click', function () {
    var id = $(this).data('upgrade');
    var cost = costFor(id);
    if (state.points < cost) return;
    state.points -= cost;
    levels[id] = (levels[id] || 0) + 1;
    if (id === 'a') state.a += deltaA();
    if (id === 'b') state.b += deltaB();
    if (id === 'r') state.r += deltaR();
    if (id === 'd') state.d = Math.round((state.d + deltaD()) * 100) / 100;
    saveState();
    updateAll();
  });

  // --- Prestige actions (scale: wait for more currency to reset for more) ---
  function doReset(layerKey) {
    var n = maxAffordablePrestige(layerKey);
    if (n < 1) return;
    var gain = layerKey === 'pointers' ? gainFromPrestige('pointers') : n;
    if (layerKey === 'pointers') {
      state.pointers = roundPrestige(state.pointers + gain);
      state.points = 0;
    } else if (layerKey === 'callStack') {
      state.callStackExpansions = roundPrestige(state.callStackExpansions + gain);
      state.points = 0;
      state.pointers = 0;
    } else if (layerKey === 'rootAccess') {
      state.rootAccess = roundPrestige(state.rootAccess + gain);
      state.points = 0;
      state.pointers = 0;
      state.callStackExpansions = 0;
    }
    state.a = 1;
    state.b = 1;
    state.r = 1;
    state.d = 1;
    levels = { a: 0, b: 0, r: 0, d: 0 };
  }
  $('.prestige-btn').on('click', function () {
    var layer = parseInt($(this).data('layer'), 10);
    var key = layer === 1 ? 'pointers' : layer === 2 ? 'callStack' : 'rootAccess';
    if (maxAffordablePrestige(key) >= 1) {
      doReset(key);
      saveState();
      updateAll();
    }
  });

  function updatePrestigeDisplay() {
    $('#disp-pointers').text(formatPrestige(state.pointers));
    $('#disp-callstack').text(formatPrestige(state.callStackExpansions));
    $('#disp-root').text(formatPrestige(state.rootAccess));
  }

  function updateAll() {
    updateCurrency();
    buildRecursionVisual();
    updatePrestigeButtons();
    updatePrestigeDisplay();
    updateUpgradeCards();
  }

    // --- Settings panel: open/close + reset game ---
    $('#settings-btn').on('click', function () {
      $('#settings-panel').addClass('open');
    });
  
    $('#close-settings-btn').on('click', function () {
      $('#settings-panel').removeClass('open');
    });
  
    // Close when clicking outside the content
    $('#settings-panel').on('click', function (e) {
      if ($(e.target).is('#settings-panel')) {
        $('#settings-panel').removeClass('open');
      }
    });
  
    $('#reset-game-btn').on('click', function () {
      var sure = window.confirm(
        'Are you sure you want to reset your game?\n\nThis will remove all points, upgrades, and prestige currencies.'
      );
      if (!sure) return;
      resetGame();
      $('#settings-panel').removeClass('open');
    });
  // --- Game loop: add points each tick ---
  function tick() {
    var now = Date.now();
    var dt = (now - state.lastTick) / 1000;
    state.points += productionPerSecond() * dt;
    state.lastTick = now;
    updateAll();
  }

  loadState();
  state.lastTick = Date.now();
  updateAll();

  setInterval(tick, 100);
  setInterval(function () {
    saveState();
  }, AUTO_SAVE_INTERVAL_MS);
})(jQuery);

