import type { RouteObject } from 'react-router'
import { RequireAuth } from '../auth/RequireAuth'
import { ConversationScreen } from '../screens/chat/ConversationScreen'
import { ConversationsScreen } from '../screens/chat/ConversationsScreen'
import { FolderDetailScreen } from '../screens/folders/FolderDetailScreen'
import { FoldersScreen } from '../screens/folders/FoldersScreen'
import { GoalDetailScreen } from '../screens/goals/GoalDetailScreen'
import { GoalsScreen } from '../screens/goals/GoalsScreen'
import { NotFoundScreen } from '../screens/NotFoundScreen'
import { ProfileScreen } from '../screens/profile/ProfileScreen'
import { RouteErrorScreen } from '../screens/RouteErrorScreen'
import { SharedViewScreen } from '../screens/shared/SharedViewScreen'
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
      { path: '/s/:token', element: <SharedViewScreen /> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              { index: true, element: <ConversationsScreen /> },
              { path: 'chat/:conversationId', element: <ConversationScreen /> },
              { path: 'goals', element: <GoalsScreen /> },
              { path: 'goals/:goalId', element: <GoalDetailScreen /> },
              { path: 'folders', element: <FoldersScreen /> },
              { path: 'folders/:folderId', element: <FolderDetailScreen /> },
              { path: 'profile', element: <ProfileScreen /> },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundScreen /> },
    ],
  },
]
