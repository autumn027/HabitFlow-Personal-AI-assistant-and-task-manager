import { HabitHistory, HabitTask } from '../types';
import { PrioritizedTask } from '../context/AppContext';

/**
 * Intelligent Prioritization Engine
 * 
 * Scores each habit based on multiple factors to recommend
 * which tasks the user should focus on today.
 */

function daysBetween(dateStr1: string, dateStr2: string): number {
  const d1 = new Date(dateStr1.replace(/-/g, '/'));
  const d2 = new Date(dateStr2.replace(/-/g, '/'));
  return Math.round(Math.abs(d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDateStr(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function prioritizeTasks(
  tasks: HabitTask[],
  history: HabitHistory
): PrioritizedTask[] {
  const today = new Date();
  const todayStr = formatDateStr(today);
  const yesterdayStr = formatDateStr(new Date(today.getTime() - 86400000));
  
  // Pre-compute sorted date keys for the history
  const allDates = Object.keys(history).sort();
  const totalDaysTracked = allDates.length || 1; // avoid division by zero

  const results: PrioritizedTask[] = tasks.map((task, originalIndex) => {
    let score = 0;
    const reasons: string[] = [];

    // --- Factor 1: Recency of completion ---
    // Tasks not done recently should get higher priority
    const completionDates = allDates.filter(d => history[d]?.includes(originalIndex));
    const lastCompletedDate = completionDates.length > 0
      ? completionDates[completionDates.length - 1]
      : null;

    if (!lastCompletedDate) {
      score += 40;
      reasons.push('Never completed — needs attention');
    } else {
      const daysSince = daysBetween(lastCompletedDate, todayStr);
      if (daysSince > 7) {
        score += 30;
        reasons.push(`Not done in ${daysSince} days`);
      } else if (daysSince > 3) {
        score += 20;
        reasons.push(`${daysSince} days since last completion`);
      } else if (daysSince > 1) {
        score += 10;
        reasons.push('Recently missed');
      } else {
        score += 2;
      }
    }

    // --- Factor 2: Streak impact ---
    // If the task was completed yesterday but not today, completing it preserves a streak
    const doneYesterday = history[yesterdayStr]?.includes(originalIndex);
    const doneToday = history[todayStr]?.includes(originalIndex);

    if (doneYesterday && !doneToday) {
      score += 25;
      reasons.push('Complete today to keep your streak alive!');
    }

    // If already done today, reduce urgency
    if (doneToday) {
      score -= 50;
      reasons.push('Already completed today ✓');
    }

    // --- Factor 3: Completion rate ---
    // Tasks with low completion rates need more attention
    const completionRate = totalDaysTracked > 0
      ? completionDates.length / totalDaysTracked
      : 0;

    if (completionRate < 0.3) {
      score += 25;
      reasons.push(`Low consistency (${Math.round(completionRate * 100)}% rate)`);
    } else if (completionRate < 0.5) {
      score += 15;
      reasons.push(`Moderate consistency (${Math.round(completionRate * 100)}% rate)`);
    } else if (completionRate < 0.7) {
      score += 5;
      reasons.push(`Good consistency (${Math.round(completionRate * 100)}% rate)`);
    } else {
      reasons.push(`Excellent consistency (${Math.round(completionRate * 100)}% rate)`);
    }

    // --- Factor 4: Task type weighting ---
    if (task.type === 'target_quest') {
      score += 15;
      reasons.push('Milestone Quest — deadline-sensitive');
    } else if (task.type === 'daily_sprint') {
      score += 10;
      reasons.push('Daily Sprint — time-limited');
    }

    // --- Factor 5: End date urgency ---
    if (task.endDate) {
      const daysUntilEnd = daysBetween(todayStr, task.endDate);
      const isPast = todayStr > task.endDate;

      if (isPast) {
        score -= 10; // Past deadline, lower relevance
      } else if (daysUntilEnd < 3) {
        score += 20;
        reasons.push(`⚠️ Deadline in ${daysUntilEnd} day(s)!`);
      } else if (daysUntilEnd < 7) {
        score += 10;
        reasons.push(`Deadline approaching (${daysUntilEnd} days)`);
      }
    }

    return {
      originalIndex,
      name: task.name,
      score: Math.max(0, score), // Clamp to 0 minimum
      reasons: reasons.filter(r => r.length > 0),
    };
  });

  // Sort by descending score
  results.sort((a, b) => b.score - a.score);

  return results;
}
