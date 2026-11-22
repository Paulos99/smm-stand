// Battle rounds. Every battle = PER_BATTLE random rounds from ROUNDS (the same for both players) + «Допрос клиента» as the final.
// To add a round type: put its id into ROUNDS and TITLES, register it in game.mjs (ROUND_KINDS: pick/view/score)
// and add a screen in web/game/battle.js (ROUND_UI). Task parts live in battle-bank.js.
export const ROUNDS = ['format', 'plan', 'pitch'];
export const PER_BATTLE = 2;
export const TITLES = { format: 'Формат-рулетка', plan: 'Контент-план за 60 секунд', pitch: 'Питч за 30 секунд', dopros: 'Один клиент, два агента' };
export const ABOUT = {
  format: 'Ниша и цель клиента. Выберите лучший формат и в одном предложении объясните почему.',
  plan: 'Разложите 7 идей по дням недели по правилам брифа. Уложитесь в 60 секунд.',
  pitch: 'Клиент сомневается, что ему нужен SMM. Убедите его за 30 секунд текстом или голосом.',
  dopros: 'Оба агента допрашивают одного и того же ИИ-клиента: до 6 вопросов, потом ваша идея. Судья считает факты и оценивает идею.',
};
