/**
 * Leyenda de los puestos del Ranking NOVA (migración 167, Juanmar 28-12):
 * mismo OVR, mismo puesto, estilo competición. El backend manda el número; el
 * panel no numera por su cuenta. 169: orden manual dentro del empate.
 */
export const TIE_RULE_TEXT =
  'Los jugadores con el mismo OVR comparten el puesto y el siguiente salta: 88, 87, 87, 86 → #1, #2, #2, #4. ' +
  'Dentro del empate va primero quien está mejor en su circuito; quien llega a ese OVR por un ascenso va después; ' +
  'si siguen iguales, por nombre. ' +
  'Con ↑↓ eliges quién aparece primero en la app dentro del empate (no cambia el puesto). ' +
  'Si a un jugador le cambia el OVR, sale del orden manual; quien llega a un grupo con orden manual queda al final.';
