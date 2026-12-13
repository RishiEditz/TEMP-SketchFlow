// Ready-made ML starting points: one per task, each with a title, an idea and (where useful)
// labels or columns. The Machine Learning page turns one of these into a complete project with the
// same generator a hand-written description uses. Nothing here needs AI or a network.
import type { MLTask } from './runtime';
import type { MLChoice } from './gen';

export interface MLTemplate extends MLChoice {
  task: MLTask;
  summary: string;
  emoji: string;
  /** What the finished project does, in the user's words. */
  outcome: string;
}

export const ML_TEMPLATES: MLTemplate[] = [
  {
    task: 'digit-classification', modelId: 'glyph-digits', emoji: '🔢',
    title: 'Digit recogniser', summary: 'Draw a number, the app reads it.',
    idea: 'Draw a digit on a canvas and see the predicted number with a confidence chart, plus a test page that scores the model on samples it was not trained on.',
    outcome: 'Works immediately: the trained weights are included, and a "How it works" page explains the network.',
  },
  {
    task: 'image-classification', modelId: 'tfjs-image', emoji: '🖼️',
    title: 'Image classifier', summary: 'Upload a photo, get the top classes.',
    idea: 'Upload an image, see the predicted class and the probabilities for every class, with a drag-and-drop area and a camera option on phones.',
    labels: ['class A', 'class B', 'class C'],
    outcome: 'Interface, preprocessing and result display work; add a TensorFlow.js model file to get predictions (the app says "model not loaded" until then).',
  },
  {
    task: 'object-detection', modelId: 'coco-detector', emoji: '📦',
    title: 'Object detector', summary: 'Box the objects in a photo.',
    idea: 'Upload a photo and see detected objects drawn as labelled boxes with confidence scores, and a list of the counts per class.',
    outcome: 'Interface and drawing work; add a model (COCO-SSD or ONNX) to detect real objects.',
  },
  {
    task: 'text-classification', modelId: 'text-bow', emoji: '🏷️',
    title: 'Message classifier', summary: 'Spam, support, feedback — from your examples.',
    idea: 'Paste a message and see which category it belongs to, with a table of the labelled examples and a form to add more and retrain in the browser.',
    labels: ['spam', 'support', 'feedback'],
    outcome: 'Works offline: a bag-of-words model trains on your examples in the browser in milliseconds.',
  },
  {
    task: 'sentiment-analysis', modelId: 'sentiment-lexicon', emoji: '💬',
    title: 'Sentiment analyser', summary: 'Positive, neutral or negative, with reasons.',
    idea: 'Type a review and get a sentiment score, the words that pushed it up or down and negation handling ("not good" is not positive).',
    outcome: 'Works offline: a bundled lexicon plus an ML component, with the influential words shown.',
  },
  {
    task: 'chatbot', modelId: 'faq-retrieval', emoji: '🤖',
    title: 'FAQ chatbot', summary: 'Answers from your own questions and answers.',
    idea: 'A chat window that answers questions using a knowledge base you edit in the app. When nothing matches closely it says so instead of guessing.',
    outcome: 'Works offline: retrieval over your FAQ entries, no API key, no network.',
  },
  {
    task: 'question-answering', modelId: 'qa-extractive', emoji: '🔎',
    title: 'Document Q&A', summary: 'Ask a question, get the sentence that answers it.',
    idea: 'Paste one or more documents, ask a question, and see the best-matching passage with its source highlighted.',
    outcome: 'Works offline: retrieval over your documents; it quotes the source instead of inventing an answer.',
  },
  {
    task: 'tabular-prediction', modelId: 'tabular-logreg', emoji: '📊',
    title: 'Table prediction', summary: 'Predict a column from the other columns.',
    idea: 'Load a CSV, pick the column to predict, train a model in the browser, and see the accuracy, a confusion table and a form to predict a new row.',
    outcome: 'Works offline: trained in your browser on your CSV (a sample dataset is included).',
  },
  {
    task: 'data-analysis', modelId: 'data-analysis', emoji: '📈',
    title: 'Data analysis', summary: 'Statistics, group-by tables and charts from a CSV.',
    idea: 'Drop in a CSV and see column types, missing values, summaries, group-by totals and charts, with a filter you can change.',
    outcome: 'Works offline: no model needed — descriptive statistics and SVG charts computed from your data.',
  },
];

/** Templates for the tasks the current project does not use yet (or all of them). */
export function templatesFor(task?: MLTask): MLTemplate[] {
  return task ? ML_TEMPLATES.filter((t) => t.task !== task) : ML_TEMPLATES;
}

export function templateByTask(task: MLTask): MLTemplate | undefined {
  return ML_TEMPLATES.find((t) => t.task === task);
}
