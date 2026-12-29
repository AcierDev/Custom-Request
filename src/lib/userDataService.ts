import { getCollection } from "./mongodb";
import { ObjectId } from "mongodb";
import { createHash } from "node:crypto";

// Define the user data structure
export interface UserData {
  userId: string;
  email?: string; // Add optional email field
  storeData: any; // This will store the serialized state from the custom store
  lastUpdated: Date;
}

export interface UserPaletteArchive {
  userId: string;
  email?: string;
  lastUpdated?: Date;
  savedPalettes: any[];
  paletteFolders: any[];
}

// Collection name
const COLLECTION_NAME = "userData";

/**
 * Save user data to MongoDB
 * @param userId The user's ID
 * @param storeData The data to save
 * @returns The document ID, or null if another tab has saved a newer revision.
 */
export async function saveUserData(
  userId: string,
  storeData: any,
  email?: string,
  expectedRevision?: number,
): Promise<string | null> {
  // Older clients only send the next version. They started at 1 in memory,
  // so their first write may be v2 even when storage hasn't been created.
  const next = storeData?.dataSyncVersion;
  const previous = expectedRevision === undefined ? next - 1 : expectedRevision;
  if (!Number.isSafeInteger(next) || !Number.isSafeInteger(previous) ||
      previous < 0 || next !== previous + 1) return null;
  // An old tab can send v2 after restoring an empty workspace. It has no
  // proof it ever saw v1, so only a client explicitly based on v1 can
  // advance it. Both initial formats still accept unversioned documents.
  const allowInitial = previous === 0 || (expectedRevision === undefined && next === 2);
  try {
    const collection = await getCollection(COLLECTION_NAME);
    const fields = { storeData, email, lastUpdated: new Date() };
    // Check and advance the revision atomically, including for old documents
    // with an ordinary ObjectId and no version field.
    const updated = await collection.findOneAndUpdate(
      {
        userId,
        "storeData.dataSyncVersion": allowInitial ? { $in: [0, null] } : previous,
      },
      { $set: fields },
      { projection: { _id: 1 } },
    );
    if (updated) return updated._id.toString();
    if (!allowInitial || await collection.findOne({ userId }, { projection: { _id: 1 } })) {
      return null;
    }

    // Concurrent first saves must collide on the existing unique _id index.
    // No new index or migration of existing user documents is necessary.
    const _id = new ObjectId(createHash("sha256").update(userId).digest().subarray(0, 12));
    const created = await collection.insertOne({ _id, userId, ...fields });
    return created.insertedId.toString();
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) return null;
    console.error("Error saving user data:", error);
    throw new Error("Failed to save user data");
  }
}

/**
 * Get user data from MongoDB
 * @param userId The user's ID
 * @returns The user's data or null if not found
 */
export async function getUserData(userId: string): Promise<UserData | null> {
  try {
    console.log("Getting user data for user:", userId);
    const collection = await getCollection(COLLECTION_NAME);
    const userData = await collection.findOne({ userId });
    return userData as UserData | null;
  } catch (error) {
    console.error("Error getting user data:", error);
    throw new Error("Failed to get user data");
  }
}

/**
 * Get every user's saved palettes for authorized admin views.
 */
export async function getAllUserPaletteArchives(): Promise<UserPaletteArchive[]> {
  try {
    const collection = await getCollection(COLLECTION_NAME);
    const users = await collection
      .find(
        {},
        {
          projection: {
            _id: 0,
            userId: 1,
            email: 1,
            lastUpdated: 1,
            "storeData.savedPalettes": 1,
            "storeData.paletteFolders": 1,
          },
        }
      )
      .sort({ lastUpdated: -1 })
      .toArray();

    return users.map((user) => ({
      userId: user.userId,
      email: user.email,
      lastUpdated: user.lastUpdated,
      savedPalettes: Array.isArray(user.storeData?.savedPalettes)
        ? user.storeData.savedPalettes
        : [],
      paletteFolders: Array.isArray(user.storeData?.paletteFolders)
        ? user.storeData.paletteFolders
        : [],
    }));
  } catch (error) {
    console.error("Error getting all user palette archives:", error);
    throw new Error("Failed to get all user palette archives");
  }
}

/**
 * Delete user data from MongoDB
 * @param userId The user's ID
 * @returns True if successful, false otherwise
 */
export async function deleteUserData(userId: string): Promise<boolean> {
  try {
    const collection = await getCollection(COLLECTION_NAME);
    const result = await collection.deleteOne({ userId });
    return result.deletedCount > 0;
  } catch (error) {
    console.error("Error deleting user data:", error);
    throw new Error("Failed to delete user data");
  }
}

/**
 * Create an API route handler for saving user data
 * This can be used in Next.js API routes
 */
export async function handleSaveUserData(req: any, res: any) {
  try {
    const { userId, storeData, email, expectedRevision } = req.body;

    if (!userId || !storeData) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const docId = await saveUserData(userId, storeData, email, expectedRevision);
    if (docId === null) return res.status(409).json({ error: "Workspace changed" });
    return res.status(200).json({ success: true, docId });
  } catch (error) {
    console.error("API error saving user data:", error);
    return res.status(500).json({ error: "Failed to save user data" });
  }
}

/**
 * Create an API route handler for getting user data
 * This can be used in Next.js API routes
 */
export async function handleGetUserData(req: any, res: any) {
  try {
    const { userId } = req.query;

    if (!userId) {
      return res.status(400).json({ error: "Missing user ID" });
    }

    const userData = await getUserData(userId);

    if (!userData) {
      return res.status(404).json({ error: "User data not found" });
    }

    return res.status(200).json({ success: true, data: userData });
  } catch (error) {
    console.error("API error getting user data:", error);
    return res.status(500).json({ error: "Failed to get user data" });
  }
}
