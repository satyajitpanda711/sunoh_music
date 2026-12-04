import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";

const AUTH_STORAGE_KEY = "sunoh_auth_session_v1";

export interface UserPlaybackPreferences {
  audioQuality: "low" | "medium" | "high";
  crossfadeSeconds: number;
  explicitContent: boolean;
}

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  country?: string;
  preferredGenres?: string[];
  preferredArtists?: string[];
  preferredVibes?: string[];
  likedCount?: number;
  preferences?: UserPlaybackPreferences;
}

type AuthStore = {
  token: string | null;
  user: AuthUser | null;
  isHydrated: boolean;

  hydrateAuth: () => Promise<void>;
  setAuth: (token: string, user: AuthUser) => Promise<void>;
  updateUser: (user: AuthUser) => Promise<void>;
  logout: () => Promise<void>;
};

export const useAuthStore = create<AuthStore>((set) => ({
  token: null,
  user: null,
  isHydrated: false,

  hydrateAuth: async () => {
    try {
      const raw = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          token?: string;
          user?: AuthUser;
        };
        if (parsed.token && parsed.user) {
          set({ token: parsed.token, user: parsed.user, isHydrated: true });
          return;
        }
      }
    } catch (err) {
      console.warn("Auth hydration warning:", err);
    }
    set({ isHydrated: true });
  },

  setAuth: async (token, user) => {
    set({ token, user, isHydrated: true });
    try {
      await AsyncStorage.setItem(
        AUTH_STORAGE_KEY,
        JSON.stringify({ token, user })
      );
    } catch (err) {
      console.warn("Auth persist warning:", err);
    }
  },

  updateUser: async (user) => {
    set({ user });
    try {
      const token = useAuthStore.getState().token;
      if (token) {
        await AsyncStorage.setItem(
          AUTH_STORAGE_KEY,
          JSON.stringify({ token, user })
        );
      }
    } catch (err) {
      console.warn("Auth update persist warning:", err);
    }
  },

  logout: async () => {
    set({ token: null, user: null });
    try {
      await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
    } catch (err) {
      console.warn("Auth clear warning:", err);
    }
  },
}));
