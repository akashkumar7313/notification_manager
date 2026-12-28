// swift-tools-version: 5.9
// The swift-tools-version declares the minimum version of Swift required to build this package.

import PackageDescription

let package = Package(
    name: "notification_manager_platform_interface",
    platforms: [
        .iOS("15.0"),
    ],
    products: [
        .library(name: "notification_manager_platform_interface", targets: ["notification_manager_platform_interface"]),
    ],
    targets: [
        .target(
            name: "notification_manager_platform_interface",
            path: "Sources/notification_manager_platform_interface"
        )
    ]
)
