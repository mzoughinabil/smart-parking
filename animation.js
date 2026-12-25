'use strict';

// Seuils logiques validés sur Wokwi (inchangés)
const SEUIL_C1 = 15;          // cm : détection si < 15
const SEUIL_C2_OCCUPE = 10;   // cm : occupé si < 10
const SEUIL_C2_LIBRE = 15;    // cm : libre si > 15
const TEMPO_LIBERATION = 500; // ms logiques (affichés dans le HUD)
const MESURES_REQUISES = 2;   // mesures consécutives
const PERIODE_MESURE = 150;   // ms simulées entre deux mesures
const ANGLE_OUVERT = 90;

// Ralenti pédagogique : 1 ms simulée = 0.25 ms réelle
// (la logique, les seuils et les 500 ms restent exactement ceux de Wokwi)
const RALENTI = 0.25;

const $ = s => document.querySelector(s);
const voiture = $('#scene .car');
const barriere = $('#scene .barrier');
const horn = $('#scene .servo-horn');
const panneauBack = $('#back-panel');
const rouge = $('#scene .led-red');
const verte = $('#scene .led-green');
const rougeSch = $('#scene .led-red-sch');
const verteSch = $('#scene .led-green-sch');
const sectionAnim = $('#animation');
const reduit = matchMedia('(prefers-reduced-motion: reduce)');

let s;
let enMarche = false;
let arretEtape = null;
let precedent = 0;

function initialiser() {
  s = {
    etat: 'FERMEE', x: -160, angle: 0, temps: 0, mesure: 0, n: 0,
    libreDepuis: null, pause: 0, fini: false, d1: 40, d2: 30
  };
  enMarche = false;
  arretEtape = null;
  panneauBack.style.display = '';
  sectionAnim.classList.remove('focus-circuit');
  $('#btn-view').textContent = 'إبراز المخطط';
  afficher();
}

function changerEtat(etat) {
  s.etat = etat;
  s.n = 0;
  s.libreDepuis = null;
}

// Distances simulées d'après la position de la voiture
function lireCapteurs() {
  s.d1 = s.x <= 20 ? Math.round(40 - (s.x + 160) * 0.2) : 40;
  s.d2 = s.x >= 140 && s.x <= 360 ? 6 : 30;
}

function confirme(condition) {
  s.n = condition ? s.n + 1 : 0;
  return s.n >= MESURES_REQUISES;
}

// Machine à états : C1 ne ferme jamais la barrière
function decider() {
  if (s.etat === 'FERMEE' && !s.fini) {
    if (confirme(s.d1 < SEUIL_C1)) changerEtat('OUVERTURE');
  } else if (s.etat === 'OUVERTE_ATTENTE_PASSAGE') {
    if (confirme(s.d2 < SEUIL_C2_OCCUPE)) changerEtat('ATTENTE_LIBERATION');
  } else if (s.etat === 'ATTENTE_LIBERATION') {
    if (s.libreDepuis === null) {
      if (confirme(s.d2 > SEUIL_C2_LIBRE)) s.libreDepuis = s.temps;
    } else if (s.d2 <= SEUIL_C2_LIBRE) {
      s.libreDepuis = null;
      s.n = 0;
    }
  }
}

function approcher(valeur, cible, pas) {
  return valeur < cible ? Math.min(valeur + pas, cible) : Math.max(valeur - pas, cible);
}

function avancer(dtReel) {
  // Temps simulé ralenti pour l'observation pédagogique
  const dt = dtReel * RALENTI;
  s.temps += dt;

  let cible = s.x;
  if (s.etat === 'FERMEE') cible = s.fini ? 480 : 0;
  else if (s.etat === 'OUVERTURE') cible = 0;
  else if (s.etat === 'OUVERTE_ATTENTE_PASSAGE') cible = 250;
  else if (s.etat === 'ATTENTE_LIBERATION') {
    if (s.x >= 250) s.pause += dt;
    cible = s.pause >= 800 ? 480 : 250;
  } else cible = 480;
  s.x = approcher(s.x, cible, dt * 0.1);

  // Barrière : 90° en ~4 secondes réelles
  const ouvre = !['FERMEE', 'FERMETURE'].includes(s.etat);
  s.angle = approcher(s.angle, ouvre ? ANGLE_OUVERT : 0, dt * 0.09);

  s.mesure += dt;
  if (s.mesure >= PERIODE_MESURE) {
    s.mesure -= PERIODE_MESURE;
    lireCapteurs();
    decider();
  }

  if (s.etat === 'OUVERTURE' && s.angle === ANGLE_OUVERT) {
    changerEtat('OUVERTE_ATTENTE_PASSAGE');
  }
  if (s.etat === 'ATTENTE_LIBERATION' && s.libreDepuis !== null &&
      s.temps - s.libreDepuis >= TEMPO_LIBERATION) {
    changerEtat('FERMETURE');
  }
  if (s.etat === 'FERMETURE' && s.angle === 0 && s.x === 480) {
    changerEtat('FERMEE');
    s.fini = true;
    enMarche = false;
  }
}

const etape = () => s.etat + (s.libreDepuis !== null ? '+tempo' : '') + (s.fini ? '+fin' : '');

function flux(selecteur, actif) {
  const anime = actif && !reduit.matches;
  document.querySelectorAll(selecteur).forEach(e => {
    if (!actif) {
      e.style.opacity = '';
      e.style.strokeWidth = '';
      e.style.strokeDashoffset = '0';
    } else if (anime) {
      e.style.opacity = String(0.7 + 0.3 * Math.sin(s.temps / 70));
      e.style.strokeWidth = '4';
      e.style.strokeDashoffset = String(-s.temps / 15);
    } else {
      e.style.opacity = '1';
      e.style.strokeWidth = '';
      e.style.strokeDashoffset = '0';
    }
  });
}

function afficher() {
  voiture.style.transform = `translateX(${s.x}px)`;
  barriere.style.transform = `rotate(${s.angle}deg)`;
  horn.style.transform = `rotate(${s.angle}deg)`;

  const ferme = s.etat === 'FERMEE' || s.etat === 'FERMETURE';
  rouge.classList.toggle('on', ferme);
  verte.classList.toggle('on', !ferme);
  if (rougeSch) rougeSch.classList.toggle('on', ferme);
  if (verteSch) verteSch.classList.toggle('on', !ferme);

  const demarre = s.temps > 0 && !s.fini;

  // C1 : ondes et signaux visibles pendant toute la détection avant l'ouverture
  const c1Actif = demarre && s.etat === 'FERMEE' && s.d1 < SEUIL_C1;

  // C2 : ondes et signaux visibles uniquement quand la voiture occupe réellement C2
  const c2Actif = demarre && s.d2 < SEUIL_C2_OCCUPE &&
                  (s.etat === 'OUVERTE_ATTENTE_PASSAGE' || s.etat === 'ATTENTE_LIBERATION');

  const commande = s.etat === 'OUVERTURE' || s.etat === 'FERMETURE';

  flux('.wave-c1', c1Actif);
  flux('.signal-c1', c1Actif);

  flux('.wave-c2', c2Actif);
  flux('.signal-c2', c2Actif);

  flux('.signal-servo', commande);
  flux('.signal-led', commande || s.etat === 'ATTENTE_LIBERATION');

  $('#hud-etat').textContent = s.etat + (s.fini ? ' (انتهت الدورة)' : '');
  $('#hud-c1').textContent = s.d1 + ' cm';
  $('#hud-c2').textContent = s.d2 + ' cm';
  $('#hud-tempo').textContent = s.libreDepuis === null ? '—' :
    Math.max(0, Math.round(TEMPO_LIBERATION - (s.temps - s.libreDepuis))) + ' ms';

  const pauseBtn = $('#btn-pause');
  pauseBtn.textContent = !enMarche && s.temps > 0 && !s.fini ? 'استئناف' : 'إيقاف مؤقت';
  pauseBtn.disabled = s.temps === 0 || s.fini;
}

function boucle(t) {
  const dt = Math.min(t - precedent, 50);
  precedent = t;
  if (enMarche) {
    for (let reste = dt; reste > 0 && enMarche; reste -= 10) {
      avancer(Math.min(reste, 10));
      if (arretEtape !== null && etape() !== arretEtape) {
        enMarche = false;
        arretEtape = null;
      }
    }
    afficher();
  }
  requestAnimationFrame(boucle);
}

$('#btn-start').onclick = () => {
  if (s.fini) initialiser();
  arretEtape = null;
  enMarche = true;
};

$('#btn-pause').onclick = () => {
  enMarche = !enMarche;
  arretEtape = null;
  afficher();
};

$('#btn-reset').onclick = initialiser;

$('#btn-step').onclick = () => {
  if (s.fini) initialiser();
  const depart = etape();
  if (reduit.matches) {
    enMarche = false;
    while (etape() === depart) avancer(10);
    afficher();
  } else {
    arretEtape = depart;
    enMarche = true;
  }
};

$('#btn-view').onclick = e => {
  const actif = sectionAnim.classList.toggle('focus-circuit');
  panneauBack.style.display = '';
  e.target.textContent = actif ? 'العرض الكامل' : 'إبراز المخطط';
};

const btnFull = $('#btn-fullscreen');

function majTexteFull() {
  const actif = sectionAnim.classList.contains('is-fullscreen');
  btnFull.textContent = actif ? 'خروج من ملء الشاشة' : 'ملء الشاشة';
}

function basculerPleinEcran() {
  const actif = sectionAnim.classList.toggle('is-fullscreen');
  document.body.style.overflow = actif ? 'hidden' : '';
  majTexteFull();
  if (actif && sectionAnim.requestFullscreen) {
    sectionAnim.requestFullscreen().catch(() => {});
  } else if (!actif && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
}

btnFull.onclick = basculerPleinEcran;

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && sectionAnim.classList.contains('is-fullscreen')) {
    sectionAnim.classList.remove('is-fullscreen');
    document.body.style.overflow = '';
    majTexteFull();
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && sectionAnim.classList.contains('is-fullscreen') && !document.fullscreenElement) {
    basculerPleinEcran();
  }
});

initialiser();
requestAnimationFrame(boucle);