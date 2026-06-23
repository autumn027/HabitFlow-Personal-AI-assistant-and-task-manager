import { GoogleGenAI, Type } from '@google/genai';
import { HabitTask } from '../types';

interface ExtractedTask {
  name: string;
  type: 'evergreen' | 'target_quest' | 'daily_sprint';
  endDate?: string;
  category?: string;
  colorCode?: string;
}

export async function extractTasksFromText(
  text: string, 
  apiKey: string, 
  model: string = 'gemini-2.0-flash'
): Promise<HabitTask[]> {
  if (!apiKey) {
    throw new Error('API key is missing. Please provide a valid Gemini API key in Settings.');
  }

  const ai = new GoogleGenAI({ apiKey });

  const prompt = `
You are an intelligent task parsing assistant for a daily tracker app.
The user has provided a natural language sentence describing tasks they need to do.
Extract the tasks and categorize them accurately.

Rules:
1. For each task, provide a descriptive 'name'.
2. Determine the 'type': If a deadline/due date is specified, use 'target_quest'. Otherwise, use 'evergreen'.
3. If there is a due date, format 'endDate' strictly as 'YYYY-MM-DD'. If no due date, omit it.
4. Auto-categorize the task into a 'category' string (e.g., "Class 10th", "Personal", "Work", "Errands", "Fitness"). 
   - Note: If the task is related to academics, studies, or assignments, categorize it as "Class 10th".
5. Assign a 'colorCode' representing priority or category using standard Tailwind CSS color prefixes (e.g., 'red' for high priority/academic, 'blue' for work, 'emerald' for health, 'violet' for personal, 'amber' for errands).

User Input: "${text}"
`;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              type: { type: Type.STRING, enum: ['evergreen', 'target_quest', 'daily_sprint'] },
              endDate: { type: Type.STRING, description: "YYYY-MM-DD" },
              category: { type: Type.STRING },
              colorCode: { type: Type.STRING }
            },
            required: ['name', 'type', 'category', 'colorCode']
          }
        }
      }
    });

    if (!response.text) {
      throw new Error("No response from AI.");
    }

    const tasks: ExtractedTask[] = JSON.parse(response.text);
    return tasks as HabitTask[];
  } catch (error: any) {
    console.error("AI Task Extraction Error:", error);
    throw new Error(error.message || "Failed to extract tasks.");
  }
}
