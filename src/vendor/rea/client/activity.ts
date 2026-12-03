/**
 * Client-side re-export of the shared activity projection.
 *
 * The projection lives in `shared/` so the Host persists exactly the rows the
 * browser streamed; this module keeps the client import surface stable.
 */

export {
  ACTIVITY_LIMIT,
  THINKING_LIMIT,
  activityFromTrace,
  activityFromTurn,
  applyActivity,
  settleActivity,
  upgradeActivity,
  type ActivityItem,
  type ActivityKind,
  type ActivityState,
} from '../shared/activity.js'
