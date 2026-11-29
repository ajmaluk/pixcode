import type { EmbeddedBrowserPermissionDeviceOption } from "@pixcode/shared";

/*The Electron device object carried by the * select-* event (with different HID/USB/Serial/Bluetooth fields) is mapped to a unified pop-up window option. */
export function readDeviceOptions(rawList: unknown): EmbeddedBrowserPermissionDeviceOption[] {
  if (!Array.isArray(rawList)) return [];
  return rawList.flatMap((device) => {
    const candidate = device as {
      deviceId?: string;
      portId?: string;
      name?: string;
      productName?: string;
      deviceName?: string;
      portName?: string;
      vendorId?: number;
      productId?: number;
      serialNumber?: string;
    };
    const deviceId = candidate.deviceId ?? candidate.portId;
    if (!deviceId) return [];
    return [
      {
        deviceId,
        name: candidate.name ?? candidate.productName ?? candidate.deviceName ?? candidate.portName,
        ...(candidate.vendorId !== undefined ? { vendorId: candidate.vendorId } : {}),
        ...(candidate.productId !== undefined ? { productId: candidate.productId } : {}),
        ...(candidate.serialNumber !== undefined ? { serialNumber: candidate.serialNumber } : {}),
      },
    ];
  });
}
