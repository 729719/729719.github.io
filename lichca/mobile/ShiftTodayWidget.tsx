import { Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, lineLimit } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { ShiftWidgetProps } from './shiftWidgetData';

const ShiftTodayWidget = (props: ShiftWidgetProps, environment: WidgetEnvironment) => {
  'widget';

  const isDark = environment.colorScheme === 'dark';
  const primary = isDark ? '#F5F7FA' : '#192B3D';
  const secondary = isDark ? '#BBC6D1' : '#64748B';
  const accent = isDark ? '#F4B183' : '#B9493E';
  const family = environment.widgetFamily;
  const coworkerLimit = family === 'systemLarge' ? 8 : family === 'systemMedium' ? 3 : 1;
  const visibleCoworkers = props.coworkers.slice(0, coworkerLimit);

  return (
    <VStack alignment="leading" spacing={5}>
      <Text modifiers={[font({ size: 10, weight: 'bold' }), foregroundStyle(secondary)]}>
        LỊCH CA · {props.dateLabel || 'HÔM NAY'}
      </Text>
      <Text modifiers={[font({ size: family === 'systemSmall' ? 19 : 24, weight: 'bold' }), foregroundStyle(accent), lineLimit(1)]}>
        {props.shiftTitle}
      </Text>
      {props.shiftTime ? (
        <Text modifiers={[font({ size: 14, weight: 'semibold' }), foregroundStyle(primary)]}>
          {props.shiftTime}{props.shiftCode ? ` · ${props.shiftCode}` : ''}
        </Text>
      ) : null}
      <Text modifiers={[font({ size: 11, weight: 'semibold' }), foregroundStyle(secondary)]}>
        {props.status === 'shift'
          ? `CÙNG CA · ${props.coworkerCount} người`
          : props.status === 'off'
            ? 'HÔM NAY · NGHỈ'
            : props.status === 'signed-out'
              ? 'ĐĂNG NHẬP ĐỂ CẬP NHẬT'
              : 'CHƯA CÓ CA ĐƯỢC PHÂN'}
      </Text>
      {visibleCoworkers.map((name, index) => (
        <Text key={`${index}-${name}`} modifiers={[font({ size: 11 }), foregroundStyle(primary), lineLimit(1)]}>
          {name}
        </Text>
      ))}
      {props.status === 'shift' && props.coworkerCount > visibleCoworkers.length ? (
        <Text modifiers={[font({ size: 10 }), foregroundStyle(secondary)]}>
          +{props.coworkerCount - visibleCoworkers.length} người nữa
        </Text>
      ) : null}
      {props.status === 'shift' && props.coworkerCount === 0 ? (
        <Text modifiers={[font({ size: 11 }), foregroundStyle(secondary)]}>
          Chưa có đồng nghiệp khác trong ca này
        </Text>
      ) : null}
    </VStack>
  );
};

export default createWidget<ShiftWidgetProps>('ShiftTodayWidget', ShiftTodayWidget);
