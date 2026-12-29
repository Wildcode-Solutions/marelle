import Foundation
import Security

/// La série, transmise par l’application à son widget à travers un trousseau partagé.
/// Ce fichier est compilé dans les deux.
struct SharedStreak: Codable {
    let streak: Int
    let lastActivityOn: String

    private static var query: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "fr.marelle.app.widget",
            kSecAttrAccount as String: "streak",
            kSecAttrAccessGroup as String:
                Bundle.main.object(forInfoDictionaryKey: "MarelleKeychainGroup") as? String ?? "",
        ]
    }

    static func load() -> SharedStreak? {
        var request = query
        request[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(request as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(SharedStreak.self, from: data)
    }

    func save() -> Bool {
        guard let data = try? JSONEncoder().encode(self) else { return false }
        let update = [kSecValueData as String: data] as CFDictionary
        var status = SecItemUpdate(Self.query as CFDictionary, update)
        if status == errSecItemNotFound {
            var item = Self.query
            item[kSecValueData as String] = data
            // Lisible par le widget de l’écran verrouillé.
            item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
            status = SecItemAdd(item as CFDictionary, nil)
        }
        return status == errSecSuccess
    }

    static func clear() {
        SecItemDelete(query as CFDictionary)
    }
}
