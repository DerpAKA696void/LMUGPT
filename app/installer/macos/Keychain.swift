import Foundation
import Security

// Credentials travel through stdin/stdout pipes, never command-line arguments or logs.
let args = CommandLine.arguments
guard args.count == 3, ["get", "set", "delete"].contains(args[1]), args[2].hasPrefix("urn:uuid:") else { exit(2) }
let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "io.github.DerpAKA696void.LMUGPT.oauth",
    kSecAttrAccount as String: args[2]]
func finish(_ status: OSStatus) -> Never {
    if status == errSecSuccess { exit(0) }
    if status == errSecItemNotFound { exit(3) }
    FileHandle.standardError.write(Data("Keychain operation failed (OSStatus \(status)).\n".utf8)); exit(1)
}
switch args[1] {
case "get":
    var read = query
    read[kSecReturnData as String] = true
    read[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(read as CFDictionary, &result)
    if status == errSecSuccess, let data = result as? Data { FileHandle.standardOutput.write(data) }
    finish(status)
case "set":
    let data = FileHandle.standardInput.readDataToEndOfFile()
    guard data.count > 0, data.count < 1024 * 1024 else { exit(2) }
    var status = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
    if status == errSecItemNotFound {
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrLabel as String] = "Let me use GPT — ChatGPT authorization"
        status = SecItemAdd(add as CFDictionary, nil)
    }
    finish(status)
default: finish(SecItemDelete(query as CFDictionary))
}
