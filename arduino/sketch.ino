/*
  Smart Parking : barriere automatique (Arduino Uno, simulation Wokwi)
  C1 : voiture devant la barriere. C2 : zone de passage.
  Regle de securite : seule la liberation de C2, apres une occupation
  confirmee, peut fermer la barriere.
*/
#include <Servo.h>

// ----- Broches -----
const byte TRIG1 = 2;
const byte ECHO1 = 3;
const byte TRIG2 = 4;
const byte ECHO2 = 5;
const byte PIN_SERVO = 9;
const byte LED_VERTE = 10;
const byte LED_ROUGE = 11;

// ----- Reglages -----
const long SEUIL_DETECTION_C1 = 15;            // cm
const long SEUIL_DETECTION_C2 = 10;            // cm
const long SEUIL_LIBERATION_C2 = 15;           // cm
const long DISTANCE_MIN = 2;                   // cm
const long DISTANCE_MAX = 200;                 // cm
const unsigned long TIMEOUT_ECHO = 25000;      // microsecondes
const unsigned long INTERVALLE_MESURE = 60;    // ms
const unsigned long DUREE_LIBERATION = 500;    // ms
const int ANGLE_FERME = 0;
const int ANGLE_OUVERT = 90;

// ----- Les trois etats du systeme -----
enum Etat { FERMEE, OUVERTE_ATTENTE_PASSAGE, OUVERTE_ZONE_OCCUPEE };

// ----- Memoire du systeme -----
Servo barriere;
Etat etat = FERMEE;
byte capteur = 1;                      // capteur a lire : 1 ou 2
byte compteur1 = 0;                    // detections consecutives de C1
byte compteur2 = 0;                    // detections consecutives de C2
bool tempoActive = false;              // chronometre de liberation
unsigned long debutLiberation = 0;
unsigned long derniereEmission = 0;

// Ouvre la barriere : servo a 90 degres, LED verte
void ouvrirBarriere() {
  barriere.write(ANGLE_OUVERT);
  digitalWrite(LED_VERTE, HIGH);
  digitalWrite(LED_ROUGE, LOW);
}

// Ferme la barriere : servo a 0 degre, LED rouge
void fermerBarriere() {
  barriere.write(ANGLE_FERME);
  digitalWrite(LED_ROUGE, HIGH);
  digitalWrite(LED_VERTE, LOW);
}

// Change d'etat et l'affiche dans le moniteur serie
void changerEtat(Etat nouvelEtat) {
  etat = nouvelEtat;
  Serial.print(F(">>> Nouvel etat : "));
  if (etat == FERMEE) Serial.println(F("FERMEE"));
  else if (etat == OUVERTE_ATTENTE_PASSAGE) Serial.println(F("OUVERTE_ATTENTE_PASSAGE"));
  else Serial.println(F("OUVERTE_ZONE_OCCUPEE"));
}

// Retourne la distance en cm, ou -1 si la mesure est invalide
long lireDistance(byte trig, byte echo) {
  digitalWrite(trig, LOW);
  delayMicroseconds(2);
  digitalWrite(trig, HIGH);             // impulsion de 10 microsecondes
  delayMicroseconds(10);
  digitalWrite(trig, LOW);

  unsigned long duree = pulseIn(echo, HIGH, TIMEOUT_ECHO);
  if (duree == 0) return -1;            // aucun echo

  long distance = (duree + 29) / 58;    // conversion en cm, arrondie
  if (distance < DISTANCE_MIN || distance > DISTANCE_MAX) return -1;
  return distance;
}

void setup() {
  Serial.begin(9600);
  pinMode(TRIG1, OUTPUT);
  pinMode(ECHO1, INPUT);
  pinMode(TRIG2, OUTPUT);
  pinMode(ECHO2, INPUT);
  digitalWrite(TRIG1, LOW);              // TRIG au repos au demarrage
  digitalWrite(TRIG2, LOW);
  pinMode(LED_VERTE, OUTPUT);
  pinMode(LED_ROUGE, OUTPUT);
  barriere.attach(PIN_SERVO);
  fermerBarriere();                     // etat initial
  changerEtat(FERMEE);
}

void loop() {
  // Attendre 60 ms entre deux emissions pour eviter les echos parasites
  while (millis() - derniereEmission < INTERVALLE_MESURE) { }
  derniereEmission = millis();

  long distance;
  if (capteur == 1) distance = lireDistance(TRIG1, ECHO1);
  else distance = lireDistance(TRIG2, ECHO2);

  Serial.print(F("C"));
  Serial.print(capteur);
  Serial.print(F(" : "));
  if (distance == -1) {
    Serial.println(F("invalide"));
  } else {
    Serial.print(distance);
    Serial.println(F(" cm"));
  }

  if (capteur == 1 && etat == FERMEE) {
    // Attendre deux detections consecutives avant d'ouvrir
    if (distance != -1 && distance <= SEUIL_DETECTION_C1) compteur1++;
    else compteur1 = 0;

    if (compteur1 >= 2) {
      ouvrirBarriere();
      compteur1 = 0;
      compteur2 = 0;
      changerEtat(OUVERTE_ATTENTE_PASSAGE);
    }
  }
  else if (capteur == 2 && etat == OUVERTE_ATTENTE_PASSAGE) {
    // Confirmer que la voiture occupe la zone de passage
    if (distance != -1 && distance <= SEUIL_DETECTION_C2) compteur2++;
    else compteur2 = 0;

    if (compteur2 >= 2) {
      compteur2 = 0;
      tempoActive = false;
      changerEtat(OUVERTE_ZONE_OCCUPEE);
    }
  }
  else if (capteur == 2 && etat == OUVERTE_ZONE_OCCUPEE) {
    // La zone doit rester libre pendant 500 ms sans interruption
    if (distance != -1 && distance >= SEUIL_LIBERATION_C2) {
      if (!tempoActive) {
        tempoActive = true;
        debutLiberation = millis();
      } else if (millis() - debutLiberation >= DUREE_LIBERATION) {
        fermerBarriere();
        compteur1 = 0;
        tempoActive = false;
        changerEtat(FERMEE);
      }
    } else {
      tempoActive = false;              // zone occupee ou mesure invalide
    }
  }

  // Alterner : C1, puis C2, puis C1...
  capteur = (capteur == 1) ? 2 : 1;
}
