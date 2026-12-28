import type { RouteObject } from 'react-router'
import { RequireAuth } from '../auth/RequireAuth'
import { ConversationRoute } from '../screens/chat/ConversationScreen'
import { ConversationsScreen } from '../screens/chat/ConversationsScreen'
import { RecentlyDeletedScreen } from '../screens/chat/RecentlyDeletedScreen'
import { AddFriendScreen } from '../screens/friends/AddFriendScreen'
import { FriendsScreen } from '../screens/friends/FriendsScreen'
import { GoalDetailScreen } from '../screens/goals/GoalDetailScreen'
import { GoalsScreen } from '../screens/goals/GoalsScreen'
import { HowItWorksScreen } from '../screens/help/HowItWorksScreen'
import { NotFoundScreen } from '../screens/NotFoundScreen'
import { ProfileScreen } from '../screens/profile/ProfileScreen'
import { ParticipantScreen } from '../screens/rating/ParticipantScreen'
import { RatingScreen } from '../screens/rating/RatingScreen'
import { RouteErrorScreen } from '../screens/RouteErrorScreen'
import { SignInScreen } from '../screens/SignInScreen'
import { AppShell } from './AppShell'

/**
 * Every route of the app. Public routes sit at the top level; everything a
 * signed-in user sees is inside RequireAuth › AppShell (the bottom tab bar).
 */
export const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorScreen />,
    children: [
      { path: '/sign-in', element: <SignInScreen /> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              { index: true, element: <ConversationsScreen /> },
              { path: 'chat/:conversationId', element: <ConversationRoute /> },
              { path: 'chats/deleted', element: <RecentlyDeletedScreen /> },
              { path: 'goals', element: <GoalsScreen /> },
              { path: 'goals/:goalId', element: <GoalDetailScreen /> },
              { path: 'rating', element: <RatingScreen /> },
              { path: 'rating/:userId', element: <ParticipantScreen /> },
              { path: 'profile', element: <ProfileScreen /> },
              { path: 'friends', element: <FriendsScreen /> },
              { path: 'add/:username', element: <AddFriendScreen /> },
              { path: 'how-it-works', element: <HowItWorksScreen /> },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundScreen /> },
    ],
  },
]
